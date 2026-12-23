import type { NextConfig } from "next";

const config: NextConfig = {
  output: "export", // every page is static until accounts arrive
  trailingSlash: true,
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || undefined,
};
export default config;
