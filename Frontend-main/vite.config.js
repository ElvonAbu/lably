import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'fs'
import path from 'path'
import dotenv from 'dotenv'

// Share the backend's .env (read-only here) so TUNNEL_TARGET / PORT are known to Vite.
dotenv.config({ path: path.resolve(__dirname, '../lablybackend/.env') })

// Reads the shared cert pair generated once via the mkcert CLI (see /certs/README.md).
// Geolocation requires a "secure context" (HTTPS, or exactly "localhost").
const certDir = path.resolve(__dirname, '../certs')
const keyPath = path.join(certDir, 'dev-key.pem')
const certPath = path.join(certDir, 'dev-cert.pem')
const hasCerts = fs.existsSync(keyPath) && fs.existsSync(certPath)

// TUNNEL MODE (TUNNEL_TARGET=frontend in lablybackend/.env): the Cloudflare tunnel puts a trusted https address in
// front of THIS server, so Vite serves plain http and Cloudflare adds the TLS.
// CHANGED (Claude, cloudflare-migration #3): TUNNEL_TARGET is the new name of NGROK_TARGET (the old one still works).
const tunnel = (process.env.TUNNEL_TARGET || process.env.NGROK_TARGET) === 'frontend'

// Where the backend listens (it serves https when the mkcert files exist and PORT is not set).
const backendPort = process.env.PORT || 3000
const backendHttps = !process.env.PORT && hasCerts
const backendTarget = process.env.BACKEND_URL || `${backendHttps ? 'https' : 'http'}://localhost:${backendPort}`

// The browser only ever talks to THIS server; it forwards API calls and the realtime socket to the
// backend. So there is no cross-origin traffic and a phone never has to trust the backend's
// certificate (that was what made websockets flaky on iPhones). The Origin header is dropped on the
// way through so the backend's CORS list does not need the tunnel address.
const forward = (proxy) => {
  proxy.on('proxyReq', (r) => r.removeHeader('origin'))
  proxy.on('proxyReqWs', (r) => r.removeHeader('origin'))
}

const proxy = {
  '/api': {
    target: backendTarget,
    changeOrigin: true,
    secure: false,
    rewrite: (p) => p.replace(/^\/api/, ''),
    configure: forward,
    // never expose the dev console through the public tunnel
    bypass: (req) => (/^\/api\/match-dev/.test(req.url || '') ? '/blocked' : undefined),
  },
  // Dev console + seed (http://localhost:5173/match-dev/console). Only when opened on this computer: through the tunnel address it is blocked.
  '/match-dev': {
    target: backendTarget,
    changeOrigin: true,
    secure: false,
    configure: forward,
    bypass: (req) => (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '') && !req.headers['x-forwarded-host'] ? undefined : '/blocked'),
  },
  '/socket.io': { target: backendTarget, changeOrigin: true, secure: false, ws: true, configure: forward },
  '/booking-email': { target: backendTarget, changeOrigin: true, secure: false, configure: forward },
}

// `npm run phone` only: the page shell (HTML, service worker, manifest) is never cached, so a phone always gets the
// newest build; the hashed files under /assets are cached for a year (their names change on every build).
const cacheRules = {
  name: 'lably-cache-rules',
  configurePreviewServer(server) {
    server.middlewares.use((req, res, next) => {
      const u = (req.url || '').split('?')[0]
      if (u.startsWith('/assets/')) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      else if (!/\.[a-z0-9]+$/i.test(u) || u.endsWith('.html') || u === '/sw.js' || u === '/manifest.webmanifest') res.setHeader('Cache-Control', 'no-cache')
      next()
    })
  },
}

export default defineConfig({
  plugins: [react(), cacheRules],
  // `npm run phone`: serves the built app (a handful of compressed-size files) instead of the hundreds of
  // separate files the dev server sends. Much faster through a tunnel. Same proxy, same port.
  preview: { host: true, port: 5173, strictPort: true, allowedHosts: true, proxy },
  server: {
    host: true, // listen on 0.0.0.0 so your phone (same Wi-Fi) can reach it
    port: 5173,
    allowedHosts: true, // allow the tunnel address as the Host header
    ...(tunnel ? { hmr: { protocol: 'wss', clientPort: 443 } } : {}), // dev hot-reload socket must go through the tunnel on 443
    https:
      hasCerts && !tunnel
        ? { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) }
        : false,
    proxy,
  },
})
