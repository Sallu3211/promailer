import { authenticate } from '../middleware/auth.js'
import { supabase } from '../config/db.js'
import { inboxQueue } from '../workers/inbox.worker.js'

export default async function inboxRoutes(app) {

  // GET /inbox
  app.get('/', { preHandler: authenticate }, async (req, reply) => {
    const limit       = parseInt(req.query.limit || 200)
    const account     = req.query.account     || null
    const repliesOnly = req.query.replies_only === 'true'

    let query = supabase
      .from('inbox_messages')
      .select('*', { count: 'exact' })
      .eq('user_id', req.user.id)
      .order('received_at', { ascending: false })
      .limit(limit)

    if (account)     query = query.eq('account_email', account)
    if (repliesOnly) query = query.eq('is_reply', true)

    const { data, count, error } = await query
    if (error) throw error

    const unread = data.filter(m => !m.read).length

    return { messages: data, total: count, unread }
  })

  // POST /inbox/fetch  — trigger manual inbox fetch
  app.post('/fetch', { preHandler: authenticate }, async (req, reply) => {
    await inboxQueue.add('fetch-inbox', { user_id: req.user.id }, {
      attempts: 2,
      removeOnComplete: true
    })
    return reply.status(202).send({ message: 'Inbox fetch queued' })
  })

  // PUT /inbox/:id/read
  app.put('/:id/read', { preHandler: authenticate }, async (req, reply) => {
    const { data, error } = await supabase
      .from('inbox_messages')
      .update({ read: true })
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .select('read')
      .single()

    if (error || !data) return reply.status(404).send({ error: 'Message not found' })
    return data
  })

  // DELETE /inbox/:id
  app.delete('/:id', { preHandler: authenticate }, async (req, reply) => {
    const { error } = await supabase
      .from('inbox_messages')
      .delete()
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)

    if (error) throw error
    return { message: 'Message deleted' }
  })
}
