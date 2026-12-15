import type { Metadata, Viewport } from 'next';
import './globals.css';
export const metadata: Metadata = {
  title: 'Pulse-K',
  description: '한국 증시의 맥박을 숫자로',
  applicationName: 'Pulse-K',
  // 아이폰 '홈 화면에 추가' 때 주소창 없이 열리게
  appleWebApp: { capable: true, title: 'Pulse-K', statusBarStyle: 'default' },
};
export const viewport: Viewport = { themeColor: '#ffffff', width: 'device-width', initialScale: 1, viewportFit: 'cover' };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="ko"><head><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css" /></head><body>{children}</body></html>;
}
