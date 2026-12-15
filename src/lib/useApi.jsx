"use client";
import { useEffect, useState } from 'react';
// GET → {data, loading, error}. 실패하면 error 설정 (화면은 샘플로 폴백). url이 없으면 요청하지 않는다.
export default function useApi(url) {
  const [s, setS] = useState({ data: null, loading: true, error: null });
  useEffect(() => {
    let alive = true;
    if (!url) { setS({ data: null, loading: false, error: null }); return; }
    setS({ data: null, loading: true, error: null }); // URL이 바뀌면 이전 결과를 지우고 다시 로딩
    fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
      .then((data) => alive && setS({ data, loading: false, error: null }))
      .catch((error) => alive && setS({ data: null, loading: false, error }));
    return () => { alive = false; };
  }, [url]);
  return s;
}
