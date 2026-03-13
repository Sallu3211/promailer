import { authenticate } from '../middleware/auth.js'
import { supabase } from '../config/db.js'
import { testConnection, sendTestEmail } from '../services/email.service.js'

export default async function accountRoutes(app) {

  // GET /accounts
  app.get('/', { preHandler: authenticate }, async (req, reply) => {
    const { data, error } = await supabase
      .from('accounts')
      .select('id,name,provider,email,smtp_host,smtp_port,daily_limit,sent_today,from_name,active,last_reset,created_at')
      .eq('user_id', req.user.id)
      .order('created_at', { ascending: false })

    if (error) throw error

    // Add remaining_today field
    const accounts = data.map(a => ({
      ...a,
      remaining_today: Math.max(0, a.daily_limit - a.sent_today)
    }))

    return { accounts }
  })

  // POST /accounts
  app.post('/', { preHandler: authenticate }, async (req, reply) => {
    const {
      name, provider, email, password, api_key, api_domain,
      smtp_host, smtp_port = 587, smtp_security = 'tls',
      daily_limit = 500, from_name = '', username = '',
      use_tls = true
    } = req.body

    if (!name || !provider || !email) {
      return reply.status(400).send({ error: 'name, provider, email are required' })
    }

    const { data, error } = await supabase
      .from('accounts')
      .insert({
        user_id: req.user.id,
        name, provider, email, password, api_key, api_domain,
        smtp_host, smtp_port, smtp_security, daily_limit,
        from_name, username, use_tls, active: true,
        sent_today: 0, last_reset: new Date().toISOString().split('T')[0]
      })
      .select('id,name,provider,email,smtp_host,daily_limit,from_name,active')
      .single()

    if (error) throw error
    return reply.status(201).send(data)
  })

  // PUT /accounts/:id
  app.put('/:id', { preHandler: authenticate }, async (req, reply) => {
    // Never allow overwriting user_id
    const { user_id, ...updates } = req.body

    const { data, error } = await supabase
      .from('accounts')
      .update(updates)
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .select()
      .single()

    if (error || !data) return reply.status(404).send({ error: 'Account not found' })
    return data
  })

  // DELETE /accounts/:id
  app.delete('/:id', { preHandler: authenticate }, async (req, reply) => {
    const { error } = await supabase
      .from('accounts')
      .delete()
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)

    if (error) throw error
    return { message: 'Account deleted' }
  })

  // POST /accounts/:id/test
  app.post('/:id/test', { preHandler: authenticate }, async (req, reply) => {
    const { data: account } = await supabase
      .from('accounts')
      .select('*')
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .single()

    if (!account) return reply.status(404).send({ error: 'Account not found' })

    const start = Date.now()
    const result = await testConnection(account)
    result.latency_ms = Date.now() - start
    return result
  })

  // POST /accounts/:id/send-test
  app.post('/:id/send-test', { preHandler: authenticate }, async (req, reply) => {
    const { to } = req.body
    if (!to) return reply.status(400).send({ error: 'to email is required' })

    const { data: account } = await supabase
      .from('accounts')
      .select('*')
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .single()

    if (!account) return reply.status(404).send({ error: 'Account not found' })

    const result = await sendTestEmail(account, to)
    return result
  })

  // GET /accounts/:id/stats
  app.get('/:id/stats', { preHandler: authenticate }, async (req, reply) => {
    const { data: account } = await supabase
      .from('accounts')
      .select('sent_today,daily_limit,last_reset')
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .single()

    if (!account) return reply.status(404).send({ error: 'Account not found' })

    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    tomorrow.setHours(0, 0, 0, 0)

    return {
      sent_today: account.sent_today,
      daily_limit: account.daily_limit,
      remaining: Math.max(0, account.daily_limit - account.sent_today),
      reset_at: tomorrow.toISOString()
    }
  })
}
