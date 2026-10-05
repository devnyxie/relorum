/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  allowedDevOrigins: ['192.168.0.83'],
  async redirects() {
    return [
      { source: "/items", destination: "/tracked", permanent: false },
      { source: "/items/:id", destination: "/tracked/:id", permanent: false },
    ]
  },
}

export default nextConfig
