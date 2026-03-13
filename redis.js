// src/config/redis.js
import Redis from 'ioredis'

export const redisClient = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
  maxRetriesPerRequest: null,  // required by BullMQ
  enableReadyCheck: false
})

redisClient.on('error', (err) => {
  console.error('[Redis] Connection error:', err.message)
})

redisClient.on('connect', () => {
  console.log('[Redis] Connected')
})
