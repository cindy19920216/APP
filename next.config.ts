import path from "path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // API가 fs로 읽는 파일을 Vercel 함수 번들에 포함한다.
  outputFileTracingIncludes: {
    '/api/boom-burst': ['./index-data/**/*'],
    '/api/capitulation': ['./public/data/capitulation_snapshot.json'],
    '/api/**/*': ['./cache-seed/**/*'],
  },
  turbopack: {
    root: path.join(__dirname),
  },
};

export default nextConfig;
