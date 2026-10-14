/** @type {import('next').NextConfig} */
import { createRequire } from 'module'
const require = createRequire(import.meta.url)
const { version } = require('./package.json')

const nextConfig = {
  // Development only: keep Next's on-screen indicator off the navigation's
  // brand footer (it defaults to bottom-left). No effect on builds.
  devIndicators: { position: 'bottom-right' },
  // Type errors fail the build. The API adapters rely on casts at the wire
  // boundary, so type-checking is the only thing that catches contract drift.
  images: {
    unoptimized: true,
  },
  // Brand artwork in a versioned folder never changes in place (a change is a
  // new folder), so browsers and CDNs may keep it for a year.
  async headers() {
    return [
      {
        source: '/brand/renorisx/v2/:file*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/training/v1/:file*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/brand/renorys/cloud-flow-v1/:file*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ]
  },
  // The RENORYS Home launcher (/platform and its Policies and AI previews) is
  // hidden for now: one Home, the app at /. Temporary (307), so browsers don't
  // remember it; the launcher's code stays, and removing this brings it back.
  async redirects() {
    return [
      { source: '/platform', destination: '/', permanent: false },
      { source: '/platform/:path*', destination: '/', permanent: false },
    ]
  },
  env: {
    // UI and API ship under one version tag (see `services/api/app/version.py`).
    // Baked in at build time so the homepage can show it — and, by comparing
    // it against `/health`'s `version`, flag a UI/API mismatch rather than
    // assuming a deploy of one always means a deploy of the other.
    NEXT_PUBLIC_APP_VERSION: version,
  },
}

export default nextConfig
