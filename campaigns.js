import { authenticate } from '../middleware/auth.js'
import { requireCredits, deductCredits, refundCredits } from '../middleware/credits.js'
import { supabase } from '../config/db.js'
import { campaignQueue } from '../workers/campaign.worker.js'

export default async function campaignRoutes(app) {

  // GET /campaigns
  app.get('/', { preHandler: authenticate }, async (req, reply) => {
    const { data, error } = await supabase
      .from('campaigns')
      .select('*')
      .eq('user_id', req.user.id)
      .order('created_at', { ascending: false })

    if (error) throw error
    return { campaigns: data }
  })

  // POST /campaigns
  app.post('/', { preHandler: authenticate }, async (req, reply) => {
    const {
      name, subject, from_name, reply_to,
      list_id, template_id, account_ids,
      track_opens = true, track_clicks = true,
      send_delay_min = 30, send_delay_max = 120,
      followup_enabled = false, followup_subject,
      followup_html, followup_days = 3
    } = req.body

    if (!name || !subject || !list_id || !template_id) {
      return reply.status(400).send({ error: 'name, subject, list_id, template_id are required' })
    }

    const { data, error } = await supabase
      .from('campaigns')
      .insert({
        user_id: req.user.id,
        name, subject, from_name, reply_to,
        list_id, template_id,
        account_ids: JSON.stringify(account_ids || []),
        track_opens, track_clicks,
        send_delay_min, send_delay_max,
        followup_enabled, followup_subject,
        followup_html, followup_days,
        status: 'draft'
      })
      .select()
      .single()

    if (error) throw error
    return reply.status(201).send(data)
  })

  // GET /campaigns/:id
  app.get('/:id', { preHandler: authenticate }, async (req, reply) => {
    const { data, error } = await supabase
      .from('campaigns')
      .select('*')
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .single()

    if (error || !data) return reply.status(404).send({ error: 'Campaign not found' })
    return data
  })

  // PUT /campaigns/:id
  app.put('/:id', { preHandler: authenticate }, async (req, reply) => {
    const { data: existing } = await supabase
      .from('campaigns')
      .select('status')
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .single()

    if (!existing) return reply.status(404).send({ error: 'Campaign not found' })
    if (existing.status !== 'draft') {
      return reply.status(400).send({ error: 'Can only edit campaigns in draft status' })
    }

    const { data, error } = await supabase
      .from('campaigns')
      .update(req.body)
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .select()
      .single()

    if (error) throw error
    return data
  })

  // DELETE /campaigns/:id
  app.delete('/:id', { preHandler: authenticate }, async (req, reply) => {
    const { error } = await supabase
      .from('campaigns')
      .delete()
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)

    if (error) throw error
    return { message: 'Campaign deleted' }
  })

  // POST /campaigns/:id/start
  app.post('/:id/start', { preHandler: authenticate }, async (req, reply) => {
    // Load campaign
    const { data: campaign } = await supabase
      .from('campaigns')
      .select('*')
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .single()

    if (!campaign) return reply.status(404).send({ error: 'Campaign not found' })
    if (!['draft', 'paused'].includes(campaign.status)) {
      return reply.status(400).send({ error: `Campaign is already ${campaign.status}` })
    }

    // Count contacts
    const { count } = await supabase
      .from('contacts')
      .select('*', { count: 'exact', head: true })
      .eq('list_id', campaign.list_id)
      .eq('unsubscribed', false)
      .eq('bounced', false)

    // Check credits
    const { data: creditData } = await supabase
      .from('user_credits')
      .select('balance')
      .eq('user_id', req.user.id)
      .single()

    if (!creditData || creditData.balance < count) {
      return reply.status(402).send({
        error: 'Insufficient credits',
        code: 'INSUFFICIENT_CREDITS',
        required: count,
        available: creditData?.balance || 0
      })
    }

    // Deduct credits
    await deductCredits(req.user.id, count, `Campaign: ${campaign.name}`)

    // Update status
    await supabase
      .from('campaigns')
      .update({ status: 'running', started_at: new Date().toISOString(), total: count })
      .eq('id', campaign.id)

    // Add to queue
    const job = await campaignQueue.add('send-campaign', {
      campaign_id: campaign.id,
      user_id: req.user.id
    }, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 }
    })

    const estimatedMinutes = Math.ceil((count * ((campaign.send_delay_min + campaign.send_delay_max) / 2)) / 60)

    return reply.status(202).send({
      message: 'Campaign queued',
      job_id: job.id,
      estimated_minutes: estimatedMinutes,
      credits_deducted: count,
      credits_remaining: creditData.balance - count
    })
  })

  // POST /campaigns/:id/pause
  app.post('/:id/pause', { preHandler: authenticate }, async (req, reply) => {
    await supabase
      .from('campaigns')
      .update({ status: 'paused' })
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)

    return { status: 'paused' }
  })

  // POST /campaigns/:id/resume
  app.post('/:id/resume', { preHandler: authenticate }, async (req, reply) => {
    const { data: campaign } = await supabase
      .from('campaigns')
      .select('*')
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .single()

    if (!campaign) return reply.status(404).send({ error: 'Not found' })
    if (campaign.status !== 'paused') return reply.status(400).send({ error: 'Campaign is not paused' })

    await supabase
      .from('campaigns')
      .update({ status: 'running' })
      .eq('id', req.params.id)

    await campaignQueue.add('send-campaign', {
      campaign_id: campaign.id,
      user_id: req.user.id,
      resume: true
    })

    return { status: 'running' }
  })

  // POST /campaigns/:id/cancel
  app.post('/:id/cancel', { preHandler: authenticate }, async (req, reply) => {
    const { data: campaign } = await supabase
      .from('campaigns')
      .select('*')
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .single()

    if (!campaign) return reply.status(404).send({ error: 'Not found' })

    // Count unsent — refund those credits
    const { count: unsent } = await supabase
      .from('campaign_recipients')
      .select('*', { count: 'exact', head: true })
      .eq('campaign_id', campaign.id)
      .eq('status', 'pending')

    if (unsent > 0) {
      await refundCredits(req.user.id, unsent, `Refund: cancelled campaign "${campaign.name}"`)
    }

    await supabase
      .from('campaigns')
      .update({ status: 'cancelled' })
      .eq('id', req.params.id)

    return { status: 'cancelled', credits_refunded: unsent || 0 }
  })

  // GET /campaigns/:id/recipients
  app.get('/:id/recipients', { preHandler: authenticate }, async (req, reply) => {
    const page = parseInt(req.query.page || 1)
    const limit = parseInt(req.query.limit || 50)
    const status = req.query.status
    const offset = (page - 1) * limit

    let query = supabase
      .from('campaign_recipients')
      .select('*', { count: 'exact' })
      .eq('campaign_id', req.params.id)
      .range(offset, offset + limit - 1)

    if (status) query = query.eq('status', status)

    const { data, count, error } = await query
    if (error) throw error

    return { recipients: data, total: count, page, pages: Math.ceil(count / limit) }
  })

  // GET /campaigns/:id/analytics
  app.get('/:id/analytics', { preHandler: authenticate }, async (req, reply) => {
    const { data: campaign } = await supabase
      .from('campaigns')
      .select('*')
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .single()

    if (!campaign) return reply.status(404).send({ error: 'Not found' })

    const total = campaign.total || 0
    const pct = (n) => total > 0 ? Math.round((n / total) * 1000) / 10 : 0

    return {
      summary: {
        total,
        sent: campaign.sent || 0,
        failed: campaign.failed || 0,
        opened: campaign.opened || 0,
        clicked: campaign.clicked || 0,
        bounced: campaign.bounced || 0,
        unsubscribed: campaign.unsubscribed || 0,
        replied: campaign.replied || 0,
        open_rate: pct(campaign.opened),
        click_rate: pct(campaign.clicked),
        bounce_rate: pct(campaign.bounced),
        unsub_rate: pct(campaign.unsubscribed)
      }
    }
  })
}
