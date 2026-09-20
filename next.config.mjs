/** @type {import('next').NextConfig} */
import { createRequire } from 'module'
const require = createRequire(import.meta.url)
const { version } = require('./package.json')

const nextConfig = {
  // Type errors fail the build. The API adapters rely on casts at the wire
  // boundary, so type-checking is the only thing that catches contract drift.
  images: {
    unoptimized: true,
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
