/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  webpack(config, { webpack }) {
    // Excel uses local ZIP streams. The patched unzipper also declares an
    // optional S3 helper, which this application does not use or bundle.
    config.plugins.push(new webpack.IgnorePlugin({
      resourceRegExp: /^@aws-sdk\/client-s3$/,
      contextRegExp: /[/\\]unzipper[/\\]lib[/\\]Open$/,
    }));
    return config;
  },
  outputFileTracingIncludes: {
    "/api/freight/export": [
      "./node_modules/@fontsource/noto-sans-sc/400.css",
      "./node_modules/@fontsource/noto-sans-sc/files/*-400-normal.woff",
      "./public/diam-logo-black.png",
    ],
  },
};

export default nextConfig;
