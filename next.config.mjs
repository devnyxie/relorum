import pkg from "./package.json" with { type: "json" }
import changelog from "./lib/changelog.json" with { type: "json" }

// The sidebar's What's new reads the entry for this version, so a release
// can't ship without one.
if (!changelog.some((entry) => entry.version === pkg.version)) {
  throw new Error(`lib/changelog.json has no entry for version ${pkg.version} (package.json)`)
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  env: {
    NEXT_PUBLIC_APP_VERSION: pkg.version,
  },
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
      { source: "/admin", destination: "/settings/admin", permanent: false },
      { source: "/admin/:tab", destination: "/settings/admin/:tab", permanent: false },
    ]
  },
}

export default nextConfig
