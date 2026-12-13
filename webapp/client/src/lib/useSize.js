import { useLayoutEffect, useRef, useState } from 'react';

/** Measures an element's width so SVG charts can render at real pixel size. */
export default function useSize(initial = 600) {
  const ref = useRef(null);
  const [width, setWidth] = useState(initial);
  useLayoutEffect(() => {
    if (!ref.current) return undefined;
    setWidth(Math.max(200, Math.floor(ref.current.getBoundingClientRect().width)));
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(200, Math.floor(entry.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}
