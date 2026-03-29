import { supabase } from '../config/db.js'
import { authenticate } from '../middleware/auth.js'

export default async function authRoutes(app) {

  app.post('/register', {
    config: { rateLimit: { max: 5, timeWindow: '1 hour' } }
  }, async (req, reply) => {
    const { email, password, name } = req.body
    if (!email || !password) {
      return reply.status(400).send({ error: 'email and password are required' })
    }
    const { data, error } = await supabase.auth.signUp({
      email, password, options: { data: { name } }
    })
    if (error) return reply.status(400).send({ error: error.message })
    // Create profile, credits, settings manually
    await supabase.from('profiles').upsert({ id: data.user.id, name }).onConflict('id').ignoreDuplicates()
    await supabase.from('user_credits').upsert({ user_id: data.user.id, balance: 500 }).onConflict('user_id').ignoreDuplicates()
    await supabase.from('user_settings').upsert({ user_id: data.user.id }).onConflict('user_id').ignoreDuplicates()
    const { data: credits } = await supabase
      .from('user_credits').select('balance').eq('user_id', data.user.id).single()
    return reply.status(201).send({
      user: { id: data.user.id, email: data.user.email, name },
      token: data.session?.access_token,
      credits: credits?.balance || 500
    })
  })

  app.post('/login', {
    config: { rateLimit: { max: 10, timeWindow: '15 minutes' } }
  }, async (req, reply) => {
    const { email, password } = req.body
    if (!email || !password) {
      return reply.status(400).send({ error: 'email and password are required' })
    }
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) return reply.status(401).send({ error: 'Invalid email or password' })
    const { data: credits } = await supabase
      .from('user_credits').select('balance').eq('user_id', data.user.id).single()
    const { data: profile } = await supabase
      .from('profiles').select('name').eq('id', data.user.id).single()
    return {
      token: data.session.access_token,
      user: { id: data.user.id, email: data.user.email, name: profile?.name || '' },
      credits: credits?.balance || 0
    }
  })

  app.post('/logout', { preHandler: authenticate }, async (req, reply) => {
    await supabase.auth.signOut()
    return { message: 'Logged out' }
  })

  app.get('/me', { preHandler: authenticate }, async (req, reply) => {
    const [{ data: profile }, { data: credits }] = await Promise.all([
      supabase.from('profiles').select('name, plan').eq('id', req.user.id).single(),
      supabase.from('user_credits').select('balance').eq('user_id', req.user.id).single()
    ])
    return {
      id: req.user.id,
      email: req.user.email,
      name: profile?.name || '',
      plan: profile?.plan || 'free',
      credits: credits?.balance || 0,
      created_at: req.user.created_at
    }
  })
}

