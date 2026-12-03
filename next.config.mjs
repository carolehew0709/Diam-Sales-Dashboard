/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  outputFileTracingIncludes: {
    "/api/freight/export": [
      "./node_modules/@fontsource/noto-sans-sc/400.css",
      "./node_modules/@fontsource/noto-sans-sc/files/*-400-normal.woff",
      "./public/diam-logo-black.png",
    ],
  },
};

export default nextConfig;
