import { authenticate } from '../middleware/auth.js'
import { supabase } from '../config/db.js'

export default async function creditsRoutes(app) {
  app.get('/', { preHandler: authenticate }, async (req, reply) => {
    const [{ data: credits }, { data: history }] = await Promise.all([
      supabase.from('user_credits').select('balance').eq('user_id', req.user.id).single(),
      supabase.from('credit_history').select('amount, balance, reason, created_at').eq('user_id', req.user.id).order('created_at', { ascending: false }).limit(100)
    ])
    const usedTotal = history?.filter(h => h.amount < 0).reduce((sum, h) => sum + Math.abs(h.amount), 0) || 0
    const addedTotal = history?.filter(h => h.amount > 0).reduce((sum, h) => sum + h.amount, 0) || 0
    return { balance: credits?.balance || 0, used_total: usedTotal, added_total: addedTotal, history: history || [] }
  })
}
