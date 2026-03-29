import { authenticate } from '../middleware/auth.js'
import { supabase } from '../config/db.js'
import { checkSpamScore } from '../services/email.service.js'

export default async function templateRoutes(app) {

  // GET /templates
  app.get('/', { preHandler: authenticate }, async (req, reply) => {
    const { data, error } = await supabase
      .from('templates')
      .select('id, name, subject, created_at')
      .eq('user_id', req.user.id)
      .order('created_at', { ascending: false })

    if (error) throw error
    return { templates: data }
  })

  // POST /templates
  app.post('/', { preHandler: authenticate }, async (req, reply) => {
    const { name, subject, html } = req.body
    if (!name || !subject || !html) {
      return reply.status(400).send({ error: 'name, subject, html are required' })
    }

    const { data, error } = await supabase
      .from('templates')
      .insert({ user_id: req.user.id, name, subject, html })
      .select()
      .single()

    if (error) throw error
    return reply.status(201).send(data)
  })

  // GET /templates/:id
  app.get('/:id', { preHandler: authenticate }, async (req, reply) => {
    const { data, error } = await supabase
      .from('templates')
      .select('*')
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .single()

    if (error || !data) return reply.status(404).send({ error: 'Template not found' })
    return data
  })

  // PUT /templates/:id
  app.put('/:id', { preHandler: authenticate }, async (req, reply) => {
    const { user_id, ...updates } = req.body

    const { data, error } = await supabase
      .from('templates')
      .update(updates)
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .select()
      .single()

    if (error || !data) return reply.status(404).send({ error: 'Template not found' })
    return data
  })

  // DELETE /templates/:id
  app.delete('/:id', { preHandler: authenticate }, async (req, reply) => {
    const { error } = await supabase
      .from('templates')
      .delete()
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)

    if (error) throw error
    return { message: 'Template deleted' }
  })

  // POST /templates/:id/spam-check
  app.post('/:id/spam-check', { preHandler: authenticate }, async (req, reply) => {
    const { data, error } = await supabase
      .from('templates')
      .select('subject, html')
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .single()

    if (error || !data) return reply.status(404).send({ error: 'Template not found' })

    return checkSpamScore(data.subject, data.html)
  })

  // POST /templates/spam-check  (check without saving)
  app.post('/spam-check', { preHandler: authenticate }, async (req, reply) => {
    const { subject, html } = req.body
    if (!subject || !html) {
      return reply.status(400).send({ error: 'subject and html are required' })
    }
    return checkSpamScore(subject, html)
  })
}
