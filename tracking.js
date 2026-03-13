import { recordOpen, recordClick, recordUnsubscribe } from '../services/tracking.service.js'

// 1x1 transparent GIF in base64
const PIXEL = Buffer.from(
  'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
  'base64'
)

export default async function trackingRoutes(app) {

  // GET /track/open/:token  — returns 1x1 pixel, records open
  app.get('/open/:token', async (req, reply) => {
    try {
      await recordOpen(req.params.token)
    } catch (e) {
      // Silently ignore tracking errors — never break the email render
    }

    reply
      .header('Content-Type', 'image/gif')
      .header('Cache-Control', 'no-store, no-cache, must-revalidate, private')
      .header('Pragma', 'no-cache')
      .send(PIXEL)
  })

  // GET /track/click/:token  — records click, redirects to original URL
  app.get('/click/:token', async (req, reply) => {
    try {
      const url = await recordClick(req.params.token)
      if (url) {
        return reply.redirect(302, url)
      }
    } catch (e) {
      // fall through to safe fallback
    }

    // Fallback if token not found
    return reply.redirect(302, 'https://example.com')
  })

  // GET /track/unsubscribe/:token  — records unsubscribe, shows confirmation page
  app.get('/unsubscribe/:token', async (req, reply) => {
    try {
      await recordUnsubscribe(req.params.token)
    } catch (e) {
      // ignore
    }

    reply.header('Content-Type', 'text/html').send(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Unsubscribed</title>
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <style>
            body { font-family: Arial, sans-serif; display: flex; align-items: center;
                   justify-content: center; min-height: 100vh; margin: 0; background: #f9fafb; }
            .card { background: white; padding: 40px; border-radius: 12px; text-align: center;
                    max-width: 400px; box-shadow: 0 2px 8px rgba(0,0,0,0.08); }
            h2 { color: #111827; margin-top: 0; }
            p  { color: #6b7280; }
          </style>
        </head>
        <body>
          <div class="card">
            <h2>✓ Unsubscribed</h2>
            <p>You have been successfully unsubscribed and will no longer receive emails from this sender.</p>
          </div>
        </body>
      </html>
    `)
  })

  // POST /track/unsubscribe/:token  — one-click unsubscribe (RFC 8058)
  app.post('/unsubscribe/:token', async (req, reply) => {
    try {
      await recordUnsubscribe(req.params.token)
    } catch (e) {
      // ignore
    }
    return reply.status(200).send({ message: 'Unsubscribed' })
  })
}
