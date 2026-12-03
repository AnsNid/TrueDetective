import { useEffect, useState } from 'react';

/**
 * Tracks the rendered content width of an element via ResizeObserver,
 * so SVG charts can rebuild their viewBox to fill the container exactly.
 * Returns [ref, width]; width starts at 0 until the first measurement.
 *
 * ref 为回调式: 元素随数据到达才挂载(骨架→内容)时也能触发测量,
 * 不依赖首次渲染时元素已存在。
 */
export function useElementWidth<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w != null) setWidth(w);
    });
    observer.observe(el);
    setWidth(el.getBoundingClientRect().width);
    return () => observer.disconnect();
  }, [el]);

  return [setEl, width] as const;
}
