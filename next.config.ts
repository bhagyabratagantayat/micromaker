import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  serverExternalPackages: ['better-sqlite3', 'mysql2', 'puppeteer-core', 'archiver'],
};

export default nextConfig;
