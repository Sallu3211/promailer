// ecosystem.config.cjs
// PM2 config — start both processes with: pm2 start ecosystem.config.cjs
// Save and enable autostart: pm2 save && pm2 startup

module.exports = {
  apps: [
    {
      name:         'promailer-api',
      script:       'server.js',
      instances:    1,
      autorestart:  true,
      watch:        false,
      max_memory_restart: '500M',
      env_production: {
        NODE_ENV: 'production'
      },
      error_file:  './logs/api-error.log',
      out_file:    './logs/api-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss'
    },
    {
      name:         'promailer-worker',
      script:       'worker.js',
      instances:    1,
      autorestart:  true,
      watch:        false,
      max_memory_restart: '400M',
      env_production: {
        NODE_ENV: 'production'
      },
      error_file:  './logs/worker-error.log',
      out_file:    './logs/worker-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss'
    }
  ]
}
