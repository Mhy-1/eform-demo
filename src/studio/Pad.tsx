import { useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { snap } from './outline';
import { copies, Sheet, Stack, Stub, type Copy } from './Paper';
import { useRows, type Rows } from './useRows';

const curls: Record<Copy, number> = { white: 14, canary: 10, pink: 8 };
/** Binding, then the stub, above the perforation. */
const head = 50;
const stub = 26;

export interface Layout {
  readonly sheet: number;
  /** How much of each sheet the one above leaves in sight. None on a phone, where the copies lie in the tray. */
  readonly edge: number;
  readonly scale: number;
}
const flat: Layout = { sheet: 0, edge: 0, scale: 1 };

function layoutFor(room: number, scale: number): Layout {
  const units = room / scale;
  const share = units >= 900 ? 0.2 : units >= 700 ? 0.165 : units >= 560 ? 0.14 : 0;
  const edge = snap(Math.min(units * share, 200) * scale);
  // The sets underneath stand out a little beyond the sheets on the far side.
  return { sheet: Math.max(0, snap(room - 2 * edge - 12)), edge, scale };
}

/** The room there is, measured before the first paint and again whenever it changes. */
export function useLayout(root: { current: HTMLElement | null }): Layout {
  const [layout, setLayout] = useState(flat);
  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return;
    const measure = () => {
      const next = layoutFor(element.clientWidth, parseFloat(getComputedStyle(document.documentElement).fontSize) / 16);
      setLayout((now) => (now.sheet === next.sheet && now.edge === next.edge && now.scale === next.scale ? now : next));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => watch.disconnect();
  }, [root]);
  return layout;
}

export interface Geometry extends Layout {
  readonly top: number;
  readonly height: number;
}

/** What the tear leaves behind for the next picture: the pad, and where on the screen it lay. */
export interface TornFrom extends Geometry {
  readonly at: { readonly left: number; readonly top: number };
}

interface PadProps {
  front: Copy;
  mirrored: boolean;
  lift: (copy: Copy) => void;
  liftLabel: Record<Copy, string>;
  names: Record<Copy, string>;
  white: ReactNode;
  copy: (copy: 'canary' | 'pink', rows: Rows) => ReactNode;
  /** Drawn over the sheets, which are then out of sight: the tear. */
  over?: ((geometry: Geometry, rows: Rows) => ReactNode) | undefined;
  tab?: ReactNode;
  body?: Ref<HTMLDivElement>;
}

export function Pad({ front, mirrored, lift, liftLabel, names, white, copy, over, tab, body }: PadProps) {
  const root = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const { sheet, edge, scale } = useLayout(root);
  const rows = useRows(form, white, sheet);
  const { height } = rows;
  const [longer, setLonger] = useState(0);
  const top = Math.round(head * scale);
  const width = sheet + 2 * edge;

  // The file on the canary copy is as long as it is. Lying under, the copy is cut to the pad; pulled out, it runs on.
  useLayoutEffect(() => {
    const file = front === 'canary' && root.current?.querySelector<HTMLElement>('.sheet[data-copy="canary"] .file > code');
    setLonger(file ? (file.offsetParent as HTMLElement).offsetTop + file.offsetTop + file.offsetHeight + 44 * scale : 0);
  }, [front, copy, scale, sheet]);

  const away = (one: Copy) => Math.abs(copies.indexOf(one) - copies.indexOf(front));
  const order = [...copies].sort((a, b) => away(a) - away(b));
  return (
    <div className="pad" ref={root}>
      <div
        className="padBody"
        ref={body}
        data-over={!!over || undefined}
        style={{ width: width || undefined, height: top + Math.max(height, longer), ['--edge' as string]: `${edge}px` }}
      >
        <Bound {...{ sheet, edge, scale, top, height, mirrored }} />
        {copies.map((one, i) => {
          if (one !== 'white' && !edge) return null;
          const isFront = one === front;
          const tall = one === 'canary' ? Math.max(height, longer) : height;
          return (
            <div
              key={one}
              className="sheet"
              data-copy={one}
              data-front={isFront || undefined}
              style={{
                top,
                insetInlineStart: i * edge,
                width: sheet || '100%',
                height: tall || undefined,
                zIndex: copies.length - order.indexOf(one),
              }}
            >
              <Sheet copy={one} width={sheet} height={tall - (2 - i) * 5} from={i * edge} curl={curls[one]} mirrored={mirrored} />
              <div
                className="on"
                role="group"
                aria-label={names[one]}
                tabIndex={-1}
                ref={one === 'white' ? form : undefined}
                inert={!isFront}
              >
                {one === 'white' ? white : copy(one, rows)}
              </div>
              {!isFront && (
                <button
                  type="button"
                  className="lift"
                  data-side={i > copies.indexOf(front) ? 'end' : 'start'}
                  aria-label={liftLabel[one]}
                  title={liftLabel[one]}
                  onClick={() => lift(one)}
                />
              )}
            </div>
          );
        })}
        {over?.({ sheet, edge, scale, top, height }, rows)}
        {sheet > 0 && !over && <div style={{ position: 'absolute', top, insetInline: 0 }}>{tab}</div>}
      </div>
    </div>
  );
}

/** What stays on the desk when the copies are torn off: the binding, the stubs and the sets still to come. */
export function Bound({ sheet, edge, scale, top, height, mirrored }: Geometry & { mirrored: boolean }) {
  const strip = Math.round(stub * scale);
  return (
    <>
      <div className="under" style={{ top }}>
        <Stack width={sheet + 2 * edge} height={height} mirrored={mirrored} />
      </div>
      {sheet > 0 &&
        [...copies]
          .reverse()
          .filter((one) => edge || one === 'white')
          .map((one) => {
            const from = copies.indexOf(one) * edge;
            return (
              <div key={one} className="stub" style={{ top: top - strip, insetInlineStart: from }}>
                <Stub copy={one} width={sheet} height={strip} from={from} mirrored={mirrored} />
              </div>
            );
          })}
      <div className="binding" />
    </>
  );
}
