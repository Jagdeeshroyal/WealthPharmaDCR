import type { NextConfig } from 'next';
import { initOpenNextCloudflareForDev } from '@opennextjs/cloudflare';

const nextConfig: NextConfig = {
  outputFileTracingRoot: __dirname,
  // Uses Cloudflare's `cloudflare:sockets`, which webpack can't bundle; the Worker build resolves it.
  serverExternalPackages: ['worker-mailer'],
};

export default nextConfig;

// Gives `next dev` access to the Cloudflare bindings (local D1) declared in wrangler.jsonc.
void initOpenNextCloudflareForDev();
