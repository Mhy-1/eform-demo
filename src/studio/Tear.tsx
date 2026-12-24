import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { between, cuts, eye, rise, wholeWay } from './bend';
import type { Geometry } from './Pad';
import { copies, Sheet, type Copy } from './Paper';

/** A tug before the first hole gives, then the rest goes in one pull. */
const pull = (t: number) => (t < 0.16 ? t * t * 1.4 : 0.036 + 0.964 * ((t - 0.16) / 0.84) ** 1.35);

/** Let go before this much is torn, and the paper falls back. */
const enough = 0.28;

interface TearProps {
  geometry: Geometry;
  mirrored: boolean;
  still: (copy: Copy) => ReactNode;
  /** Where the pointer took hold of the perforation, when the visitor tears by hand. */
  grip: number | null;
  done: () => void;
  letGo: () => void;
}

/**
 * The tear itself. A sheet cannot bend in CSS, so each copy is cut into upright strips that share their edges and are
 * laid along the curve. They are made once from the drawn sheet and only moved after that.
 */
export function Tear({ geometry, mirrored, still, grip, done, letGo }: TearProps) {
  const root = useRef<HTMLDivElement>(null);
  const { sheet, edge, top, height } = geometry;
  const width = sheet + 2 * edge;

  useLayoutEffect(() => {
    const stage = root.current!;
    const sheets = Array.from(stage.querySelectorAll<HTMLElement>('.whole'), (whole) => {
      const copy = whole.dataset.copy as Copy;
      const count = Math.round(sheet / (copy === 'white' ? 37 : 66));
      const step = sheet / count;
      const bent = document.createElement('div');
      bent.className = 'bent';
      const strips = Array.from({ length: count }, (_, i) => {
        const strip = document.createElement('div');
        strip.className = 'strip';
        strip.style.width = `${step + 0.6}px`;
        const inner = whole.cloneNode(true) as HTMLElement;
        inner.className = 'cutOut';
        inner.style.left = `${-i * step}px`;
        inner.style.width = `${sheet}px`;
        const shades = [document.createElement('i'), document.createElement('i')] as const;
        strip.append(inner, ...shades);
        bent.append(strip);
        return { strip, shades };
      });
      const fall = document.createElement('div');
      fall.className = 'fall';
      whole.before(fall, bent);
      return { copy, from: copies.indexOf(copy) * edge, step, strips, fall };
    });

    const draw = (front: number) => {
      for (const { copy, from, step, strips, fall } of sheets) {
        const count = strips.length;
        const edges = cuts(front - copies.indexOf(copy) * 24, from, sheet, count, rise[copy]);
        // In Arabic the tear starts from the right: the same curve, read from the other end.
        const near = (i: number) => (mirrored ? count - i : i);
        const place = (i: number) => (mirrored ? { ...edges[near(i)]!, x: sheet - edges[near(i)]!.x } : edges[i]!);
        const slope = (i: number) => Math.abs((edges[Math.min(i + 1, count)]!.z - edges[Math.max(i - 1, 0)]!.z) / step) * 0.27;
        strips.forEach(({ strip, shades }, i) => {
          strip.style.transform = between(place(i), place(i + 1), step);
          shades[0].style.opacity = String(slope(near(i)));
          shades[1].style.opacity = String(slope(near(i + 1)));
        });
        const lifted = edges[0]!.z;
        fall.style.opacity = String(Math.min(lifted / 30, 1) * 0.38);
        fall.style.transform = `translate(${(mirrored ? -0.22 : 0.22) * lifted}px, ${lifted * 0.26}px) scaleX(${Math.min(Math.max((front - from) / sheet, 0), 1)})`;
      }
    };

    const end = wholeWay(width);
    let frame = 0;
    let front = 0;
    const run = (from: number, to: number, time: number, ease: (t: number) => number, then: () => void) => {
      let began = 0;
      frame = requestAnimationFrame(function next(now) {
        began ||= now;
        const t = Math.min((now - began) / time, 1);
        draw(from + (to - from) * ease(t));
        if (t < 1) frame = requestAnimationFrame(next);
        else then();
      });
    };
    const follow = (e: PointerEvent) => {
      front = Math.min(Math.max((mirrored ? -1 : 1) * (e.clientX - grip!), 0) * 1.12, end);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => draw(front));
    };
    const fallBack = () => {
      stop();
      run(front, 0, 260, (t) => 1 - (1 - t) ** 3, letGo);
    };
    const release = () => {
      stop();
      const left = 1 - front / end;
      if (front < 4) run(0, end, 760, pull, done);
      else if (left < 1 - enough) run(front, end, 140 + 520 * left, (t) => 1 - (1 - t) ** 2, done);
      else fallBack();
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', follow);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', fallBack);
    };

    draw(0);
    if (grip === null) run(0, end, 760, pull, done);
    else {
      window.addEventListener('pointermove', follow);
      window.addEventListener('pointerup', release);
      // The browser took the touch for itself, to scroll with. Nobody pulled.
      window.addEventListener('pointercancel', fallBack);
    }
    return () => {
      stop();
      stage.querySelectorAll('.bent, .fall').forEach((one) => one.remove());
    };
    // The tear runs once, on the sheets as they were when it began.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="tear" ref={root} aria-hidden style={{ perspective: eye, perspectiveOrigin: `50% ${top + height / 2}px` }}>
      {[...copies]
        .reverse()
        .filter((copy) => edge || copy === 'white')
        .map((copy) => (
          <div key={copy} className="ripped" style={{ top, insetInlineStart: copies.indexOf(copy) * edge, width: sheet, height }}>
            <div className="whole" data-copy={copy}>
              <Sheet
                copy={copy}
                width={sheet}
                height={height - (2 - copies.indexOf(copy)) * 5}
                from={copies.indexOf(copy) * edge}
                curl={12}
                mirrored={mirrored}
                bare
              />
              <div className="on">{still(copy)}</div>
            </div>
          </div>
        ))}
    </div>
  );
}
