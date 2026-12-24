import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import type { Copy } from './Paper';

type Lower = Exclude<Copy, 'white'>;

interface TrayProps {
  open: Lower | null;
  setOpen: (copy: Lower | null) => void;
  names: Record<Lower, string>;
  closeLabel: string;
  /** The line of each copy that belongs to the row being filled in. */
  peek: (copy: Lower) => ReactNode;
  sheet: (copy: Lower) => ReactNode;
  only?: Lower;
}

/** On a phone the two lower copies wait at the foot of the screen with one line showing, and are pulled up to be read. */
export function Tray({ open, setOpen, names, closeLabel, peek, sheet, only }: TrayProps) {
  const panel = useRef<HTMLDialogElement>(null);
  const pull = useRef<{ from: number; by: number } | null>(null);
  const [by, setBy] = useState(0);

  useEffect(() => {
    const dialog = panel.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // The tray belongs to the narrow layout, as in small.css. A copy left pulled up in a wider one would be out of sight
  // and still hold the page behind it.
  useEffect(() => {
    if (!open) return;
    const narrow = matchMedia('(max-width: 679px)');
    const leave = () => !narrow.matches && setOpen(null);
    narrow.addEventListener('change', leave);
    return () => narrow.removeEventListener('change', leave);
  }, [open, setOpen]);

  const start = (e: PointerEvent) => {
    pull.current = { from: e.clientY, by: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const follow = (e: PointerEvent) => {
    if (!pull.current) return;
    pull.current.by = e.clientY - pull.current.from;
    setBy(pull.current.by);
  };
  const release = () => {
    const moved = pull.current?.by ?? 0;
    pull.current = null;
    setBy(0);
    return moved;
  };
  return (
    <>
      <div className="tray">
        {(['canary', 'pink'] as const)
          .filter((copy) => !only || copy === only)
          .map((copy) => (
            <button
              key={copy}
              type="button"
              className="peek"
              data-copy={copy}
              aria-label={names[copy]}
              style={{ translate: `0 ${Math.max(Math.min(by, 0), -40)}px` }}
              onPointerDown={start}
              onPointerMove={follow}
              onPointerUp={() => release() < -24 && setOpen(copy)}
              onPointerCancel={release}
              onClick={() => setOpen(copy)}
            >
              {peek(copy)}
            </button>
          ))}
      </div>
      <dialog
        ref={panel}
        className="pulled"
        data-copy={open ?? undefined}
        aria-label={open ? names[open] : undefined}
        onClose={() => setOpen(null)}
        onClick={(e) => e.target === e.currentTarget && setOpen(null)}
        style={{ translate: `0 ${Math.max(by, 0)}px` }}
      >
        {open && (
          <>
            <div
              className="pullBar"
              onPointerDown={start}
              onPointerMove={follow}
              onPointerUp={() => release() > 60 && setOpen(null)}
              onPointerCancel={release}
            >
              <button type="button" className="plain" onPointerDown={(e) => e.stopPropagation()} onClick={() => setOpen(null)}>
                {closeLabel}
              </button>
            </div>
            <div className="pulledSheet">{sheet(open)}</div>
          </>
        )}
      </dialog>
    </>
  );
}
