/** @type {import('next').NextConfig} */
const nextConfig = {
  // Type errors fail the build. The API adapters rely on casts at the wire
  // boundary, so type-checking is the only thing that catches contract drift.
  images: {
    unoptimized: true,
  },
}

export default nextConfig
