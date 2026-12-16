"use client";
import { useEffect, useState } from 'react';
// GET → {data, loading, error}. 실패하면 error 설정 (화면은 샘플로 폴백). url이 없으면 요청하지 않는다.
// refreshMs를 주면 화면이 보이는 동안 그 간격으로 조용히 다시 받는다(기존 값은 유지). 앱으로 돌아올 때도 바로 갱신.
export default function useApi(url, refreshMs) {
  const [s, setS] = useState({ data: null, loading: true, error: null });
  useEffect(() => {
    let alive = true;
    if (!url) { setS({ data: null, loading: false, error: null }); return; }
    setS({ data: null, loading: true, error: null }); // URL이 바뀌면 이전 결과를 지우고 다시 로딩
    const load = (silent) => fetch(url, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
      .then((data) => alive && setS({ data, loading: false, error: null }))
      .catch((error) => alive && !silent && setS({ data: null, loading: false, error }));
    load(false);
    if (!refreshMs) return () => { alive = false; };
    const tick = () => { if (document.visibilityState === 'visible') load(true); };
    const id = setInterval(tick, refreshMs);
    document.addEventListener('visibilitychange', tick);
    return () => { alive = false; clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, [url, refreshMs]);
  return s;
}
