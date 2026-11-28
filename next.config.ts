import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  agentRules: false,
  distDir: process.env.REGISTRY_V2_PREVIEW === "1" ? ".next-preview" : ".next",
};
export default config;
