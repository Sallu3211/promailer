import { Queue, Worker } from 'bullmq'
import { redisClient } from '../config/redis.js'
import { supabase } from '../config/db.js'
import { sendEmail } from '../services/email.service.js'
import { buildTrackingLinks } from '../services/tracking.service.js'
import { replaceMergeTags } from '../utils/merge-tags.js'

// Queue — imported by routes and worker.js to add jobs
export const campaignQueue = new Queue('campaigns', { connection: redisClient })

// Worker — runs in worker.js process
export function startCampaignWorker() {
  const worker = new Worker('campaigns', async (job) => {
    const { campaign_id, user_id } = job.data
    console.log(`[Worker] Processing campaign ${campaign_id}`)

    // Load campaign
    const { data: campaign } = await supabase
      .from('campaigns')
      .select('*')
      .eq('id', campaign_id)
      .single()

    if (!campaign || campaign.status === 'cancelled') return

    // Load accounts
    const accountIds = JSON.parse(campaign.account_ids || '[]')
    const { data: accounts } = await supabase
      .from('accounts')
      .select('*')
      .in('id', accountIds)
      .eq('user_id', user_id)

    // Load pending recipients
    const { data: recipients } = await supabase
      .from('campaign_recipients')
      .select('*, contacts(*)')
      .eq('campaign_id', campaign_id)
      .eq('status', 'pending')

    if (!recipients?.length) {
      await supabase.from('campaigns').update({
        status: 'completed',
        finished_at: new Date().toISOString()
      }).eq('id', campaign_id)
      return
    }

    // Load template
    const { data: template } = await supabase
      .from('templates')
      .select('*')
      .eq('id', campaign.template_id)
      .single()

    let accountIndex = 0

    for (const recipient of recipients) {
      // Check if paused / cancelled between sends
      const { data: check } = await supabase
        .from('campaigns')
        .select('status')
        .eq('id', campaign_id)
        .single()

      if (check?.status === 'paused' || check?.status === 'cancelled') {
        console.log(`[Worker] Campaign ${campaign_id} paused/cancelled — stopping`)
        return
      }

      const contact = recipient.contacts
      const account = accounts[accountIndex % accounts.length]
      accountIndex++

      // Build personalized email
      let html = replaceMergeTags(template.html, contact)
      let subject = replaceMergeTags(campaign.subject, contact)

      // Add tracking pixels + rewrite links
      if (campaign.track_opens || campaign.track_clicks) {
        html = await buildTrackingLinks(html, {
          campaign_id,
          recipient_id: recipient.id,
          track_opens: campaign.track_opens,
          track_clicks: campaign.track_clicks
        })
      }

      // Send
      try {
        await sendEmail(account, {
          to: contact.email,
          from_name: campaign.from_name || account.from_name,
          reply_to: campaign.reply_to,
          subject,
          html
        })

        await supabase.from('campaign_recipients')
          .update({ status: 'sent', sent_at: new Date().toISOString() })
          .eq('id', recipient.id)

        await supabase.rpc('increment_campaign_stat', {
          p_campaign_id: campaign_id,
          p_field: 'sent'
        })

      } catch (err) {
        console.error(`[Worker] Failed to send to ${contact.email}:`, err.message)

        await supabase.from('campaign_recipients')
          .update({ status: 'failed', error: err.message })
          .eq('id', recipient.id)

        await supabase.rpc('increment_campaign_stat', {
          p_campaign_id: campaign_id,
          p_field: 'failed'
        })
      }

      // Delay between sends (random between min and max seconds)
      const delay = randomBetween(campaign.send_delay_min, campaign.send_delay_max) * 1000
      await sleep(delay)
    }

    // Mark complete
    await supabase.from('campaigns').update({
      status: 'completed',
      finished_at: new Date().toISOString()
    }).eq('id', campaign_id)

    console.log(`[Worker] Campaign ${campaign_id} completed`)

  }, {
    connection: redisClient,
    concurrency: 2  // max 2 campaigns running at once per worker
  })

  worker.on('failed', (job, err) => {
    console.error(`[Worker] Job ${job.id} failed:`, err.message)
  })

  return worker
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function randomBetween(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min
}
