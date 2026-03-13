import 'dotenv/config'
import Fastify from 'fastify'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import multipart from '@fastify/multipart'
import rateLimit from '@fastify/rate-limit'
import { redisClient } from './src/config/redis.js'

import authRoutes     from './src/routes/auth.js'
import accountRoutes  from './src/routes/accounts.js'
import contactRoutes  from './src/routes/contacts.js'
import templateRoutes from './src/routes/templates.js'
import campaignRoutes from './src/routes/campaigns.js'
import inboxRoutes    from './src/routes/inbox.js'
import creditsRoutes  from './src/routes/credits.js'
import statsRoutes    from './src/routes/stats.js'
import trackingRoutes from './src/routes/tracking.js'
import settingsRoutes from './src/routes/settings.js'

const app = Fastify({ logger: true })

await app.register(helmet)
await app.register(cors, {
  origin: process.env.FRONTEND_URL || '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
})
await app.register(multipart, { limits: { fileSize: 50 * 1024 * 1024 } })
await app.register(rateLimit, {
  redis: redisClient,
  max: 200,
  timeWindow: '1 minute',
  keyGenerator: (req) => req.user?.id || req.ip,
  errorResponseBuilder: () => ({
    error: 'Too many requests — slow down',
    code: 'RATE_LIMITED',
    statusCode: 429
  })
})

// Public
await app.register(trackingRoutes, { prefix: '/v1/track'    })
await app.register(authRoutes,     { prefix: '/v1/auth'     })

// Protected
await app.register(accountRoutes,  { prefix: '/v1/accounts'  })
await app.register(contactRoutes,  { prefix: '/v1/contacts'  })
await app.register(templateRoutes, { prefix: '/v1/templates' })
await app.register(campaignRoutes, { prefix: '/v1/campaigns' })
await app.register(inboxRoutes,    { prefix: '/v1/inbox'     })
await app.register(creditsRoutes,  { prefix: '/v1/credits'   })
await app.register(statsRoutes,    { prefix: '/v1/stats'     })
await app.register(settingsRoutes, { prefix: '/v1/settings'  })

app.get('/health', async () => ({
  status: 'ok',
  time: new Date().toISOString(),
  env: process.env.NODE_ENV || 'development'
}))

app.setErrorHandler((error, req, reply) => {
  app.log.error(error)
  const statusCode = error.statusCode || 500
  reply.status(statusCode).send({
    error: error.message || 'Internal Server Error',
    code: error.code || 'INTERNAL_ERROR',
    statusCode
  })
})

try {
  await app.listen({ port: parseInt(process.env.PORT) || 3000, host: '0.0.0.0' })
  console.log(`ProMailer API running on port ${process.env.PORT || 3000}`)
} catch (err) {
  app.log.error(err)
  process.exit(1)
}
