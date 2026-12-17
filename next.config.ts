import path from "path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // API가 fs로 읽는 파일을 Vercel 함수 번들에 포함한다.
  outputFileTracingIncludes: {
    '/api/boom-burst': ['./index-data/**/*'],
    '/api/capitulation': ['./public/data/capitulation_snapshot.json'],
    '/api/**/*': ['./cache-seed/**/*'],
  },
  // Vercel CDN 공용 캐시: 계산이 무거운 API 결과를 모든 사용자·서버가 함께 쓴다.
  // max-age 동안은 그대로 주고, 지나면 옛 값을 즉시 주면서 뒤에서 새로 계산한다(stale-while-revalidate).
  // 오류 응답(5xx)은 CDN이 저장하지 않는다. 휴대폰 쪽 저장은 src/lib/useApi.jsx가 맡는다.
  async headers() {
    const cdn = (maxAge: number, swr: number) => [
      { key: 'Vercel-CDN-Cache-Control', value: `max-age=${maxAge}, stale-while-revalidate=${swr}` },
      { key: 'Cache-Control', value: 'no-store' }, // 브라우저는 저장하지 않고 늘 CDN에 묻는다
    ];
    const rule = (source: string, maxAge: number, swr: number) => ({ source, headers: cdn(maxAge, swr) });
    const DAY = 86400;
    return [
      // 실시간 시세: 짧게만 공유
      rule('/api/market', 10, 60),
      rule('/api/index-history', 10, 60),
      rule('/api/company', 30, 300),
      // 장중 5분 단위 계산
      rule('/api/themes', 300, DAY),
      rule('/api/styles', 300, DAY),
      rule('/api/breadth', 300, DAY),
      rule('/api/sectors', 300, DAY),
      // 하루 단위 데이터
      rule('/api/stocks', 600, DAY),
      rule('/api/earnings', 600, DAY),
      rule('/api/pbr', 600, DAY),
      rule('/api/exports/:path*', 600, DAY),
      rule('/api/boom-burst', 600, DAY),
      rule('/api/capitulation', 600, DAY),
    ];
  },
  turbopack: {
    root: path.join(__dirname),
  },
};

export default nextConfig;
