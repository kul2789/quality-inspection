// PM2 definition for the production server. Used by scripts/deploy.sh.
// The PM2 daemon runs as root (it manages other apps too); this app runs as `ubuntu`.
const dir = process.env.QI_DEPLOY_DIR || '/home/ubuntu/app/qi';

module.exports = {
  apps: [
    {
      name: 'quality-inspection',
      cwd: `${dir}/current/apps/api`,
      // Our own Node 24 (installed by `deploy.sh setup`), started as a plain program
      // (interpreter: 'none'). With a Node interpreter PM2 would first run its own wrapper
      // from the daemon's install folder (/root/...), which the `ubuntu` user can't read.
      script: `${dir}/node/bin/node`,
      // The server is small and shared: cap the heap and restart only this app if it grows.
      args: '--max-old-space-size=256 dist/server.js',
      interpreter: 'none',
      max_memory_restart: '300M',
      uid: 'ubuntu',
      gid: 'ubuntu',
      exec_mode: 'fork',
      instances: 1,
      autorestart: true,
      max_restarts: 10,
      restart_delay: 2000,
      out_file: `${dir}/logs/out.log`,
      error_file: `${dir}/logs/error.log`,
      time: true,
      // Structural settings live here; secrets and site settings live in shared/.env.
      // These win over .env (Node's loadEnvFile never overrides an existing variable).
      env: {
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: '3100',
        WEB_DIST_DIR: '../web/dist',
        TRUST_PROXY: 'loopback',
      },
    },
  ],
};
