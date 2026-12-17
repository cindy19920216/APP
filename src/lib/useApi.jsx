"use client";
import { useEffect, useState } from 'react';
// GET → {data, loading, error, stale}. 실패하면 error 설정 (화면은 샘플로 폴백). url이 없으면 요청하지 않는다.
// refreshMs를 주면 화면이 보이는 동안 그 간격으로 조용히 다시 받는다(기존 값은 유지). 앱으로 돌아올 때도 바로 갱신.
// 휴대폰 저장: 마지막 응답을 localStorage에 두고, 다음에 열면 그 값을 먼저 보여준 뒤 새 값으로 바꾼다(stale=true 동안은 옛 값).
// 요청은 브라우저 캐시를 쓰지 않는다(API가 no-store로 응답). 공용 캐시는 Vercel CDN이 맡는다(next.config.ts).

const PREFIX = 'pk:api:';
const MAX_AGE = 3 * 24 * 3600 * 1000; // 사흘 넘은 저장값은 쓰지 않는다

function readSaved(url) {
  try {
    const raw = localStorage.getItem(PREFIX + url);
    if (!raw) return null;
    const { at, data } = JSON.parse(raw);
    return Date.now() - at < MAX_AGE ? data : null;
  } catch { return null; }
}

function save(url, data) {
  const value = JSON.stringify({ at: Date.now(), data });
  try { localStorage.setItem(PREFIX + url, value); }
  catch {
    // 저장 공간이 차면 오래된 저장값 절반을 지우고 한 번 더 시도
    try {
      const keys = Object.keys(localStorage).filter((k) => k.startsWith(PREFIX))
        .map((k) => { try { return [k, JSON.parse(localStorage.getItem(k)).at]; } catch { return [k, 0]; } })
        .sort((a, b) => a[1] - b[1]);
      for (const [k] of keys.slice(0, Math.ceil(keys.length / 2))) localStorage.removeItem(k);
      localStorage.setItem(PREFIX + url, value);
    } catch { /* 저장 못 해도 화면은 정상 */ }
  }
}

export default function useApi(url, refreshMs) {
  const [s, setS] = useState({ data: null, loading: true, error: null, stale: false });
  useEffect(() => {
    let alive = true;
    if (!url) { setS({ data: null, loading: false, error: null, stale: false }); return; }
    // URL이 바뀌면: 저장해 둔 값이 있으면 그걸 바로 보여주고, 없으면 로딩 상태
    const saved = readSaved(url);
    setS(saved != null ? { data: saved, loading: false, error: null, stale: true } : { data: null, loading: true, error: null, stale: false });
    const load = (silent) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
      .then((data) => { if (!alive) return; setS({ data, loading: false, error: null, stale: false }); save(url, data); })
      // 조용한 갱신(또는 저장값을 보여주는 중)이면 실패해도 화면을 그대로 둔다
      .catch((error) => alive && !silent && setS({ data: null, loading: false, error, stale: false }));
    load(saved != null);
    if (!refreshMs) return () => { alive = false; };
    const tick = () => { if (document.visibilityState === 'visible') load(true); };
    const id = setInterval(tick, refreshMs);
    document.addEventListener('visibilitychange', tick);
    return () => { alive = false; clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, [url, refreshMs]);
  return s;
}
