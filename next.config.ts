import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  experimental: {
    optimizePackageImports: ['@phosphor-icons/react'],
  },
  images: {
    unoptimized: true,
  },
  async redirects() {
    return [
      { source: '/recs', destination: '/ask', permanent: true },
      { source: '/recs/:id', destination: '/ask/:id', permanent: true },
      { source: '/copilot', destination: '/guide', permanent: true },
      { source: '/shelf', destination: '/collection', permanent: true },
    ];
  },
  async rewrites() {
    return [
      { source: '/@:handle', destination: '/collectors/:handle' },
      { source: '/@:handle/:path*', destination: '/collectors/:handle/:path*' },
    ];
  },
};

export default nextConfig;
