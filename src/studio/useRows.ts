import { useLayoutEffect, useState, type RefObject } from 'react';

export interface Rows {
  readonly heights: readonly number[];
  readonly height: number;
  /** One rem in pixels, for deciding how many lines of a copy fit beside a row. */
  readonly rem: number;
}

/**
 * The height of a white sheet and of each of its rows, kept up to date, so the other copies can print in register. They
 * are taken again whenever something else is `drawn` on it or it gets another `width`, before that is seen.
 */
export function useRows(sheet: RefObject<HTMLElement | null>, drawn: unknown, width: number): Rows {
  const [rows, setRows] = useState<Rows>({ heights: [], height: 0, rem: 16 });
  useLayoutEffect(() => {
    const element = sheet.current;
    if (!element) return;
    const measure = () => {
      // Taken from the tops, not the heights: rounding every height would let the lines drift apart down the sheet.
      const box = element.querySelector<HTMLElement>('.rows');
      const tops = Array.from(element.querySelectorAll<HTMLElement>('.rows > .row'), (row) => row.offsetTop);
      const foot = box ? box.offsetTop + box.offsetHeight - 2 : 0;
      const heights = tops.map((top, i) => (tops[i + 1] ?? foot) - top);
      const height = element.offsetHeight;
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      setRows((now) =>
        now.height === height &&
        now.rem === rem &&
        now.heights.length === heights.length &&
        now.heights.every((one, i) => one === heights[i])
          ? now
          : { heights, height, rem },
      );
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => watch.disconnect();
  }, [sheet, drawn, width]);
  return rows;
}
