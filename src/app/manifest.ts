import type { MetadataRoute } from 'next';

// 휴대폰 홈 화면에 앱처럼 설치하기 위한 설정 (Chrome '앱 설치' / '홈 화면에 추가')
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Pulse-K',
    short_name: 'Pulse-K',
    description: '한국 증시의 맥박을 숫자로',
    lang: 'ko',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
