import { Queue, Worker } from 'bullmq'
import { redisClient } from '../config/redis.js'
import { fetchAllInboxes } from '../services/imap.service.js'

// Queue — exported so routes can add jobs
export const inboxQueue = new Queue('inbox', { connection: redisClient })

// Worker — processes inbox fetch jobs
export function startInboxWorker() {
  const worker = new Worker('inbox', async (job) => {
    const { user_id } = job.data
    console.log(`[InboxWorker] Fetching inbox for user ${user_id}`)

    const result = await fetchAllInboxes(user_id)
    console.log(`[InboxWorker] Done — ${result.total} new messages across ${result.results?.length || 0} accounts`)

    return result

  }, {
    connection: redisClient,
    concurrency: 5  // fetch up to 5 users' inboxes at once
  })

  worker.on('failed', (job, err) => {
    console.error(`[InboxWorker] Job ${job?.id} failed:`, err.message)
  })

  worker.on('completed', (job) => {
    console.log(`[InboxWorker] Job ${job.id} completed`)
  })

  return worker
}
