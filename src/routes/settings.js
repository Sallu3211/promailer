import { authenticate } from '../middleware/auth.js'
import { supabase } from '../config/db.js'

export default async function settingsRoutes(app) {

  // GET /settings
  app.get('/', { preHandler: authenticate }, async (req, reply) => {
    const { data, error } = await supabase
      .from('user_settings')
      .select('*')
      .eq('user_id', req.user.id)
      .single()

    if (error && error.code !== 'PGRST116') throw error  // PGRST116 = not found (row doesn't exist yet)

    return data || {
      tracking_domain:   '',
      default_from_name: '',
      default_reply_to:  '',
      unsubscribe_text:  'Click here to unsubscribe',
      timezone:          'UTC'
    }
  })

  // PUT /settings
  app.put('/', { preHandler: authenticate }, async (req, reply) => {
    const { id, user_id, created_at, ...updates } = req.body
    updates.updated_at = new Date().toISOString()

    const { data, error } = await supabase
      .from('user_settings')
      .upsert({ user_id: req.user.id, ...updates }, { onConflict: 'user_id' })
      .select()
      .single()

    if (error) throw error
    return data
  })
}
