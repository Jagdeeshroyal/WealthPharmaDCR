import type { NextConfig } from 'next';
import { initOpenNextCloudflareForDev } from '@opennextjs/cloudflare';

const nextConfig: NextConfig = {
  outputFileTracingRoot: __dirname,
};

export default nextConfig;

// Gives `next dev` access to the Cloudflare bindings (local D1) declared in wrangler.jsonc.
void initOpenNextCloudflareForDev();
