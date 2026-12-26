import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  experimental: {
    optimizePackageImports: ['@phosphor-icons/react'],
  },
  images: {
    unoptimized: true,
  },
  async rewrites() {
    return [
      { source: '/@:handle', destination: '/collectors/:handle' },
      { source: '/@:handle/:path*', destination: '/collectors/:handle/:path*' },
    ];
  },
};

export default nextConfig;
