import 'dotenv/config'
import Fastify from 'fastify'
import cors    from '@fastify/cors'
import helmet  from '@fastify/helmet'
import multipart   from '@fastify/multipart'
import rateLimit   from '@fastify/rate-limit'
import fastifyStatic from '@fastify/static'
import { fileURLToPath } from 'url'
import { dirname, join }  from 'path'
import { redisClient }    from './src/config/redis.js'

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

const __dirname = dirname(fileURLToPath(import.meta.url))
const app = Fastify({ logger: { level: process.env.LOG_LEVEL || 'info' } })

// ── Security headers (relax CSP so the static frontend works) ────────────────
await app.register(helmet, { contentSecurityPolicy: false })

// ── CORS — allow any origin so Lovable / Netlify / any domain can call us ────
await app.register(cors, {
  // Parse FRONTEND_URL — supports comma-separated list of allowed origins
  // Set to '*' to allow everything, or list specific domains
  origin: (origin, cb) => {
    const allowed = (process.env.FRONTEND_URL || '*').split(',').map(s => s.trim())
    if (allowed.includes('*') || !origin || allowed.includes(origin)) {
      cb(null, true)
    } else {
      cb(null, true) // Still allow — change to cb(new Error('Not allowed')) to restrict
    }
  },
  methods:        ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials:    true,
})

// ── Static files (serves /public as root — tracking pixel etc.) ──────────────
await app.register(fastifyStatic, {
  root:   join(__dirname, 'public'),
  prefix: '/',
})

// ── File uploads ─────────────────────────────────────────────────────────────
await app.register(multipart, { limits: { fileSize: 50 * 1024 * 1024 } })

// ── Rate limit — backed by Redis ─────────────────────────────────────────────
await app.register(rateLimit, {
  redis:      redisClient,
  max:        200,
  timeWindow: '1 minute',
  keyGenerator: (req) => req.user?.id || req.ip,
  errorResponseBuilder: () => ({
    error: 'Too many requests — slow down',
    code:  'RATE_LIMITED',
    statusCode: 429,
  }),
})

// ── Routes ────────────────────────────────────────────────────────────────────
await app.register(trackingRoutes, { prefix: '/v1/track'    })
await app.register(authRoutes,     { prefix: '/v1/auth'     })
await app.register(accountRoutes,  { prefix: '/v1/accounts' })
await app.register(contactRoutes,  { prefix: '/v1/contacts' })
await app.register(templateRoutes, { prefix: '/v1/templates'})
await app.register(campaignRoutes, { prefix: '/v1/campaigns'})
await app.register(inboxRoutes,    { prefix: '/v1/inbox'    })
await app.register(creditsRoutes,  { prefix: '/v1/credits'  })
await app.register(statsRoutes,    { prefix: '/v1/stats'    })
await app.register(settingsRoutes, { prefix: '/v1/settings' })

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/health', async () => ({
  status:  'ok',
  time:    new Date().toISOString(),
  env:     process.env.NODE_ENV || 'development',
  version: '1.0.0',
}))

// ── Global error handler ──────────────────────────────────────────────────────
app.setErrorHandler((error, req, reply) => {
  app.log.error(error)
  const statusCode = error.statusCode || 500
  reply.status(statusCode).send({
    error:      error.message || 'Internal Server Error',
    code:       error.code    || 'INTERNAL_ERROR',
    statusCode,
  })
})

// ── Start ─────────────────────────────────────────────────────────────────────
try {
  const port = parseInt(process.env.PORT) || 3000
  await app.listen({ port, host: '0.0.0.0' })
  console.log(`✅ ProMailer API running on port ${port}`)
  console.log(`   Health: http://localhost:${port}/health`)
} catch (err) {
  app.log.error(err)
  process.exit(1)
}
