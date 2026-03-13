/**
 * worker.js — Background worker process
 * Run separately from server.js
 *
 * Windows:  node worker.js
 * PM2:      pm2 start worker.js --name promailer-worker
 */

import 'dotenv/config'
import { startCampaignWorker } from './src/workers/campaign.worker.js'
import { startInboxWorker, inboxQueue } from './src/workers/inbox.worker.js'
import { supabase } from './src/config/db.js'
import { redisClient } from './src/config/redis.js'

console.log('[Worker] Starting ProMailer background workers...')

// ── Start workers ─────────────────────────────────────────────────
const campaignWorker = startCampaignWorker()
const inboxWorker    = startInboxWorker()

console.log('[Worker] Campaign worker started')
console.log('[Worker] Inbox worker started')

// ── Scheduled: reset daily send counts at midnight ────────────────
async function resetDailyCounts() {
  const today = new Date().toISOString().split('T')[0]
  const { error } = await supabase
    .from('accounts')
    .update({ sent_today: 0, last_reset: today })
    .lt('last_reset', today)

  if (!error) console.log('[Scheduler] Daily send counts reset')
}

// Run on startup + every hour
resetDailyCounts()
setInterval(resetDailyCounts, 60 * 60 * 1000)

// ── Scheduled: fetch inboxes every 15 minutes for all active users ─
async function scheduleInboxFetch() {
  try {
    const { data: rows } = await supabase
      .from('accounts')
      .select('user_id')
      .eq('active', true)

    if (!rows?.length) return

    const uniqueUserIds = [...new Set(rows.map(r => r.user_id))]
    console.log(`[Scheduler] Queuing inbox fetch for ${uniqueUserIds.length} users`)

    for (const user_id of uniqueUserIds) {
      await inboxQueue.add('fetch-inbox', { user_id }, {
        jobId: `inbox-${user_id}-${Date.now()}`,
        attempts: 2,
        removeOnComplete: { count: 10 },
        removeOnFail:     { count: 5  }
      })
    }
  } catch (err) {
    console.error('[Scheduler] Inbox schedule error:', err.message)
  }
}

// Run 2 minutes after startup, then every 15 minutes
setTimeout(scheduleInboxFetch, 2 * 60 * 1000)
setInterval(scheduleInboxFetch, 15 * 60 * 1000)

// ── Graceful shutdown ─────────────────────────────────────────────
async function shutdown() {
  console.log('[Worker] Shutting down gracefully...')
  await campaignWorker.close()
  await inboxWorker.close()
  await redisClient.quit()
  process.exit(0)
}

process.on('SIGTERM', shutdown)
process.on('SIGINT',  shutdown)

console.log('[Worker] All workers running. Waiting for jobs...')
