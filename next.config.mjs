/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  // Lets scripts/update-screenshots.mjs build into its own directory so it
  // never collides with a `.next` a `next dev` session is actively using.
  ...(process.env.SCREENSHOT_DIST_DIR ? { distDir: process.env.SCREENSHOT_DIST_DIR } : {}),
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  allowedDevOrigins: ['192.168.0.83'],
}

export default nextConfig
