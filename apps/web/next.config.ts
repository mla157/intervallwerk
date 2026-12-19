import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');

const nextConfig: NextConfig = {
  output: 'standalone',
  devIndicators: false,
  transpilePackages: ['@intervallwerk/core', '@intervallwerk/integrations'],
  outputFileTracingRoot: rootDir,
};

export default nextConfig;
