import { authenticate } from '../middleware/auth.js'
import { supabase } from '../config/db.js'

export default async function statsRoutes(app) {

  // GET /stats/dashboard
  app.get('/dashboard', { preHandler: authenticate }, async (req, reply) => {
    const uid = req.user.id

    const [
      { data: campaigns },
      { count: totalContacts },
      { data: credits },
      { count: activeAccounts }
    ] = await Promise.all([
      supabase
        .from('campaigns')
        .select('*')
        .eq('user_id', uid)
        .order('created_at', { ascending: false }),
      supabase
        .from('contacts')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', uid),
      supabase
        .from('user_credits')
        .select('balance')
        .eq('user_id', uid)
        .single(),
      supabase
        .from('accounts')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', uid)
        .eq('active', true)
    ])

    const completed = campaigns?.filter(c => c.status === 'completed') || []
    const totalSent  = completed.reduce((s, c) => s + (c.sent    || 0), 0)
    const totalOpen  = completed.reduce((s, c) => s + (c.opened  || 0), 0)
    const totalClick = completed.reduce((s, c) => s + (c.clicked || 0), 0)
    const totalBase  = completed.reduce((s, c) => s + (c.total   || 0), 0)

    const avgOpenRate  = totalBase > 0 ? Math.round((totalOpen  / totalBase) * 1000) / 10 : 0
    const avgClickRate = totalBase > 0 ? Math.round((totalClick / totalBase) * 1000) / 10 : 0

    return {
      total_sent:        totalSent,
      total_campaigns:   campaigns?.length || 0,
      avg_open_rate:     avgOpenRate,
      avg_click_rate:    avgClickRate,
      active_accounts:   activeAccounts  || 0,
      total_contacts:    totalContacts   || 0,
      credits_remaining: credits?.balance || 0,
      recent_campaigns:  campaigns?.slice(0, 5) || []
    }
  })

  // GET /stats/accounts
  app.get('/accounts', { preHandler: authenticate }, async (req, reply) => {
    const { data, error } = await supabase
      .from('accounts')
      .select('id, name, email, provider, sent_today, daily_limit, last_reset, active')
      .eq('user_id', req.user.id)

    if (error) throw error

    return {
      accounts: data.map(a => ({
        ...a,
        remaining_today: Math.max(0, a.daily_limit - a.sent_today)
      }))
    }
  })

  // GET /stats/campaigns  — aggregate send history by day
  app.get('/campaigns', { preHandler: authenticate }, async (req, reply) => {
    const { data, error } = await supabase
      .from('campaigns')
      .select('name, status, total, sent, opened, clicked, bounced, unsubscribed, created_at, finished_at')
      .eq('user_id', req.user.id)
      .order('created_at', { ascending: false })
      .limit(50)

    if (error) throw error
    return { campaigns: data }
  })
}
