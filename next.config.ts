import type { NextConfig } from 'next';
import { initOpenNextCloudflareForDev } from '@opennextjs/cloudflare';

const nextConfig: NextConfig = {
  outputFileTracingRoot: __dirname,
  // Payslip PDF uploads go through a Server Action (default limit 1 MB).
  experimental: { serverActions: { bodySizeLimit: '2mb' } },
};

export default nextConfig;

// Gives `next dev` access to the Cloudflare bindings (local D1) declared in wrangler.jsonc.
void initOpenNextCloudflareForDev();
