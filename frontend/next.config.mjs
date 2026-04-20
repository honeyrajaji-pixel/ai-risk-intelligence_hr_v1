/** @type {import('next').NextConfig} */
const nextConfig = {
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: "http://localhost:8000/api/:path*",
      },
    ];
  },
  // Redirect legacy frontend paths to their renamed equivalents.
  // `permanent: false` → 307, so we can drop these later without browser caching.
  async redirects() {
    return [
      { source: "/dashboard", destination: "/risk-summary", permanent: false },
      { source: "/dashboard/:path*", destination: "/risk-summary/:path*", permanent: false },
      { source: "/briefing", destination: "/risk-briefing", permanent: false },
      { source: "/briefing/:path*", destination: "/risk-briefing/:path*", permanent: false },
      { source: "/signals", destination: "/feeds", permanent: false },
      { source: "/signals/:path*", destination: "/feeds/:path*", permanent: false },
      { source: "/pipeline", destination: "/risk-processing", permanent: false },
      { source: "/pipeline/:path*", destination: "/risk-processing/:path*", permanent: false },
      { source: "/graph", destination: "/graphs", permanent: false },
      { source: "/graph/:path*", destination: "/graphs/:path*", permanent: false },
    ];
  },
};

export default nextConfig;
