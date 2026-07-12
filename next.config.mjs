/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  webpack: (config) => {
    // Our src/ modules use explicit .js specifiers on relative imports (required
    // by Node's ESM loader when running src/worker.ts and scripts/* directly via
    // tsx) — webpack needs this alias to resolve those back to the real .ts files.
    config.resolve.extensionAlias = {
      '.js': ['.ts', '.tsx', '.js'],
    };
    return config;
  },
};

export default nextConfig;
