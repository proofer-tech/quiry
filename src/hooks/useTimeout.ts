"use client";
import { useCallback, useEffect, useRef } from "react";

// deps 가 바뀔 때마다 delay ms 뒤에 fn 을 한 번 부른다. 그 전에 deps 가 바뀌거나 언마운트되면 취소한다. delay 가 null 이면 걸지 않는다.
export function useTimeout(fn: () => void, delay: number | null, deps: unknown[]) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (delay === null) return;
    const id = setTimeout(() => ref.current(), delay);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [delay, ...deps]);
}

// 디바운스: 돌려받은 함수를 부르면 delay ms 뒤에 fn 을 부르고, 그 안에 다시 부르면 앞의 예약을 취소한다. 언마운트되면 취소한다.
export function useDebounce(fn: () => void, delay: number) {
  const ref = useRef(fn);
  ref.current = fn;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => ref.current(), delay);
  }, [delay]);
}
