/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['@electric-sql/pglite', 'postgres'],
  eslint: { ignoreDuringBuilds: true },
}

export default nextConfig
