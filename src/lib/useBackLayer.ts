'use client';
import { useEffect, useRef } from 'react';

// 휴대폰(브라우저) 뒤로가기로 앱 안의 화면을 닫는다.
// 열린 화면(층)마다 history에 한 칸씩 쌓아 두고, 뒤로가기가 눌리면 가장 깊은 층의 close를 부른다.
// 화면 안의 ‹ 버튼 등으로 직접 닫으면 남는 칸을 history.go(-n)으로 되돌린다(그때 생기는 popstate는 무시).
// history 조작은 한 박자 늦춰 한 번에 맞춘다 — 같은 렌더에서 여러 층이 열리고 닫혀도(개발 모드의 effect 두 번 실행 포함) 칸 수가 어긋나지 않게.
type Layer = { depth: number; close: () => void };
const stack: Layer[] = [];
let pushed = 0; // 지금 history에 쌓여 있는 우리 칸 수
let ignore = 0;
let bound = false;
let timer: ReturnType<typeof setTimeout> | null = null;

function sync() {
  timer = null;
  const diff = stack.length - pushed;
  if (diff > 0) for (let i = 0; i < diff; i++) history.pushState({ pulseK: ++pushed }, '');
  else if (diff < 0) { ignore++; pushed = stack.length; history.go(diff); }
}
const schedule = () => { if (!timer) timer = setTimeout(sync, 0); };

function bind() {
  if (bound || typeof window === 'undefined') return;
  bound = true;
  history.scrollRestoration = 'manual';
  window.addEventListener('popstate', () => {
    if (ignore > 0) { ignore--; return; }
    if (pushed > 0) pushed--;
    const top = stack.pop();
    if (top) { top.close(); window.scrollTo(0, 0); }
    schedule();
  });
}

/** open 동안 뒤로가기 한 번 = close(). depth가 클수록 먼저 닫힌다 (탭 0 < 상세 화면 1 < 그 안의 상세 2). */
export default function useBackLayer(open: boolean, close: () => void, depth = 1) {
  const ref = useRef(close);
  ref.current = close;
  useEffect(() => {
    if (!open) return;
    bind();
    const layer: Layer = { depth, close: () => ref.current() };
    // 부모·자식 effect 실행 순서와 상관없이 깊은 층이 위에 오도록 넣는다
    let i = stack.length;
    while (i > 0 && stack[i - 1].depth > depth) i--;
    stack.splice(i, 0, layer);
    schedule();
    return () => {
      const j = stack.indexOf(layer);
      if (j < 0) return; // 뒤로가기로 닫힌 경우
      stack.splice(j, 1);
      schedule();
    };
  }, [open, depth]);
}
