/** Small drawn marks. Everything is a stroke in the current colour. */
const paths = {
  tick: 'M3 11.5C5 13 6.6 15 7.6 17.4 9.4 11 13 5.6 18 2',
  grip: 'M7 5h.01M13 5h.01M7 10h.01M13 10h.01M7 15h.01M13 15h.01',
  calendar: 'M4 6h12v10H4zM4 9h12M7 4v3M13 4v3',
  clock: 'M10 3.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM10 6.5V10l2.5 1.6',
  undo: 'M8 5 4 9l4 4M4 9h7.5a4 4 0 0 1 0 8H9',
  redo: 'M12 5l4 4-4 4M16 9H8.5a4 4 0 0 0 0 8H11',
  up: 'M5 12l5-5 5 5',
  down: 'M5 8l5 5 5-5',
  plus: 'M10 4v12M4 10h12',
  cross: 'M5 5l10 10M15 5 5 15',
  along: 'M3 10h13M12 6l4 4-4 4',
} as const;

export const Mark = ({ name, size = 20 }: { name: keyof typeof paths; size?: number }) => (
  <svg className={`mark is-${name}`} width={size} height={size} viewBox="0 0 20 20" aria-hidden>
    <path d={paths[name]} pathLength={1} />
  </svg>
);

/** The brand: three sheets, one line written through all of them. */
export const Brand = () => (
  <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden>
    <path d="M12 9h16v20H12z" fill="#f5c1c8" />
    <path d="M8 6h16v20H8z" fill="#f8e68d" />
    <path d="M4 3h16v20H4z" fill="#fbf9f1" />
    <path
      d="M7 14c2-4 3.5-4 3.8-1.5S12.5 15.5 14 13s2-1.5 3 0"
      fill="none"
      stroke="#2443b4"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </svg>
);
