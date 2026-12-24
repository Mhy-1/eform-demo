import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { drop, eye, rise } from './bend';
import { Bound, useLayout, type TornFrom } from './Pad';
import { copies, Sheet, type Copy } from './Paper';
import { useRows, type Rows } from './useRows';

const curls: Record<Copy, number> = { white: 14, canary: 11, pink: 13 };

interface TornProps {
  mirrored: boolean;
  /** Laid out ahead of the tear and out of sight, so that nothing has to be built while the paper is moving. */
  waiting: boolean;
  /** Where the copies were when the last hole gave. Without it they already lie apart. */
  from: TornFrom | null;
  still: (copy: Copy, rows?: Rows) => ReactNode;
  caption: (copy: Copy) => ReactNode;
}

/** The three copies after the tear, apart on the desk, each with what it can be taken away as. */
export function Torn({ mirrored, waiting, from, still, caption }: TornProps) {
  const root = useRef<HTMLDivElement>(null);
  const white = useRef<HTMLDivElement>(null);
  const leaving = useRef<HTMLDivElement>(null);
  const { scale } = useLayout(root);
  const width = 592 * scale;
  const content = still('white');
  const rows = useRows(white, content, width);
  const { height } = rows;
  const edge = 200 * scale;

  useLayoutEffect(() => {
    if (!from || !root.current || !height) return;
    const here = root.current.getBoundingClientRect();
    const body = from.sheet + 2 * from.edge;
    const [side, down] = [from.at.left - here.left, from.at.top - here.top];
    const middle = { x: side + body / 2, y: down + from.top + from.height / 2 };
    const moves = copies.map((copy, i) => {
      const box = root.current!.querySelector<HTMLElement>(`.lying[data-copy="${copy}"]`)!;
      const to = {
        x: box.offsetLeft + box.offsetParent!.getBoundingClientRect().left - here.left,
        y: box.offsetTop + box.offsetParent!.getBoundingClientRect().top - here.top,
      };
      const near = eye / (eye - rise[copy]);
      const at = from.edge ? i * from.edge : 0;
      const start = { x: side + (mirrored ? body - at - from.sheet : at), y: down + from.top + drop };
      const x = middle.x + (start.x - middle.x) * near - to.x;
      const y = middle.y + (start.y - middle.y) * near - to.y;
      const size = (from.sheet * near) / box.offsetWidth;
      return box.animate(
        [
          { transform: `translate(${x}px, ${y}px) scale(${size})`, rotate: '0deg' },
          { transform: 'none', rotate: getComputedStyle(box).rotate },
        ],
        { duration: 980, delay: (2 - i) * 45, easing: 'cubic-bezier(.3,.05,.12,1)', fill: 'backwards' },
      );
    });
    const pad = leaving.current!;
    Object.assign(pad.style, { left: `${side}px`, top: `${down}px` });
    const up = from.at.top + window.scrollY + from.top + from.height + 80;
    const away = pad.animate([{ transform: 'none' }, { transform: `translateY(${-up}px)` }], {
      duration: 620,
      easing: 'cubic-bezier(.55,0,.85,.4)',
    });
    away.onfinish = () => (pad.hidden = true);
    return () => [...moves, away].forEach((move) => move.cancel());
    // Runs once, when the tear hands over.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!height, from]);

  return (
    <div
      className="torn"
      ref={root}
      inert={waiting}
      data-waiting={waiting || undefined}
      data-from={!!from || undefined}
      style={{ ['--edge' as string]: `${edge}px`, ['--natural' as string]: `${width}px`, ['--tall' as string]: `${height}px` }}
    >
      {from && (
        <div className="leaving" ref={leaving} aria-hidden style={{ width: from.sheet + 2 * from.edge }}>
          <Bound {...from} mirrored={mirrored} />
        </div>
      )}
      {copies.map((copy, i) => (
        <figure key={copy}>
          <div className="lying" data-copy={copy} aria-hidden>
            <div className="natural">
              <Sheet copy={copy} width={width} height={height} from={i * 200} curl={curls[copy]} mirrored={mirrored} />
              <div className="on" ref={copy === 'white' ? white : undefined}>
                {copy === 'white' ? content : still(copy, rows)}
              </div>
            </div>
          </div>
          <figcaption>{caption(copy)}</figcaption>
        </figure>
      ))}
    </div>
  );
}
