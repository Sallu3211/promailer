import { supabase } from '../config/db.js'

export async function authenticate(req, reply) {
  const authHeader = req.headers.authorization
  if (!authHeader?.startsWith('Bearer ')) {
    return reply.status(401).send({ error: 'Missing token', code: 'UNAUTHORIZED' })
  }

  const token = authHeader.split(' ')[1]

  try {
    const { data: { user }, error } = await supabase.auth.getUser(token)
    if (error || !user) {
      return reply.status(401).send({ error: 'Invalid or expired token', code: 'UNAUTHORIZED' })
    }
    req.user  = user
    req.token = token
  } catch (err) {
    return reply.status(401).send({ error: 'Token validation failed', code: 'UNAUTHORIZED' })
  }
}
