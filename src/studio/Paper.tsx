import { memo, useId } from 'react';
import { sheetOutline, stubOutline } from './outline';
import fibre from './fibre.webp';

export type Copy = 'white' | 'canary' | 'pink';
export const copies: readonly Copy[] = ['white', 'canary', 'pink'];

const stock: Record<Copy, { lit: string; base: string; dim: string; shade: string }> = {
  white: { lit: '#fffefa', base: '#fbf9f1', dim: '#f2eee1', shade: '#cfcabb' },
  canary: { lit: '#fbeea6', base: '#f8e68d', dim: '#efd76f', shade: '#cbb556' },
  pink: { lit: '#f9d1d5', base: '#f5c1c8', dim: '#ebafb7', shade: '#cf949c' },
};

interface SheetProps {
  copy: Copy;
  width: number;
  height: number;
  /** Where on the head the sheet starts. */
  from: number;
  curl: number;
  mirrored: boolean;
  /** Without its shadow, for the moment it is cut into strips and bent. */
  bare?: boolean;
}

/** In Arabic the light, the curl and the shadows change sides with the page. */
const flip = (mirrored: boolean) => (mirrored ? { transform: 'scaleX(-1)' } : undefined);

/** One sheet of paper with its light and its shadow, and nothing written on it. */
export const Sheet = memo(function Sheet({ copy, width, height, from, curl, mirrored, bare }: SheetProps) {
  const id = useId();
  if (!width || !height) return null;
  const outline = sheetOutline(width, height, from, curl);
  const { lit, base, dim } = stock[copy];
  const reach = Math.min(170, height * 0.24);
  const ref = (name: string) => `url(#${id}${name})`;
  return (
    <>
      {!bare && <div className="cast" style={{ width, height, ...flip(mirrored) }} />}
      <svg className="paper" width={width} height={height} aria-hidden style={flip(mirrored)}>
        <defs>
          <linearGradient id={`${id}light`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={lit} />
            <stop offset=".55" stopColor={base} />
            <stop offset="1" stopColor={dim} />
          </linearGradient>
          <linearGradient
            id={`${id}curl`}
            gradientUnits="userSpaceOnUse"
            x1={width - reach}
            y1={height - reach * 0.8}
            x2={width}
            y2={height}
          >
            <stop offset="0" stopColor="#3a3418" stopOpacity="0" />
            <stop offset=".34" stopColor="#3a3418" stopOpacity=".06" />
            <stop offset=".6" stopColor="#fff" stopOpacity=".34" />
            <stop offset=".84" stopColor="#fff" stopOpacity=".7" />
            <stop offset="1" stopColor="#4a4326" stopOpacity=".12" />
          </linearGradient>
          <linearGradient id={`${id}edge`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity=".9" />
            <stop offset=".5" stopColor="#fff" stopOpacity="0" />
            <stop offset=".55" stopColor="#2d2a18" stopOpacity=".1" />
            <stop offset="1" stopColor="#2d2a18" stopOpacity=".4" />
          </linearGradient>
          <linearGradient id={`${id}head`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1c2a20" stopOpacity=".12" />
            <stop offset="1" stopColor="#1c2a20" stopOpacity="0" />
          </linearGradient>
          <pattern id={`${id}fibre`} width="150" height="150" patternUnits="userSpaceOnUse">
            <image href={fibre} width="150" height="150" />
          </pattern>
          <clipPath id={`${id}cut`}>
            <path d={outline} />
          </clipPath>
        </defs>
        {!bare && <path d={outline} fill="#0a1a12" opacity=".34" transform="translate(1 1.2)" />}
        <path d={outline} fill={ref('light')} />
        <g clipPath={ref('cut')}>
          <rect width={width} height={height} fill={ref('fibre')} opacity=".7" />
          <rect width={width} height="30" fill={ref('head')} />
          <rect width={width} height={height} fill={ref('curl')} />
        </g>
        <path d={outline} fill="none" stroke={ref('edge')} />
      </svg>
    </>
  );
});

export const Stub = memo(function Stub({ copy, width, height, from, mirrored }: Omit<SheetProps, 'curl' | 'bare'>) {
  const id = useId();
  const { base, shade } = stock[copy];
  return (
    <svg className="paper" width={width} height={height} aria-hidden style={flip(mirrored)}>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={shade} />
        <stop offset=".5" stopColor={base} />
      </linearGradient>
      <path d={stubOutline(width, height, from)} transform={`translate(0 ${height})`} fill={`url(#${id})`} />
    </svg>
  );
});

const sets = 9;

/** The sets still waiting under the top one, on their board. */
export const Stack = memo(function Stack({ width, height, mirrored }: { width: number; height: number; mirrored: boolean }) {
  if (!width || !height) return null;
  const leaf = (step: number) => {
    const x = width + step * 0.55;
    const y = height + step;
    return `M4,0L${x},0L${x - 1},${y - 3}Q${x - 2},${y} ${x - 6},${y}L6,${y}Q2,${y} 2,${y - 4}Z`;
  };
  return (
    <>
      <div className="cast ofPad" style={{ width: width + 7, height: height + 17, ...flip(mirrored) }} />
      <svg className="paper" width={width} height={height} aria-hidden style={flip(mirrored)}>
        <path
          d={`M0,-38L${width + 7},-38L${width + 7},${height + 14}Q${width + 7},${height + 17} ${width + 4},${height + 17}L4,${height + 17}Q0,${height + 17} 0,${height + 13}Z`}
          fill="#8d8369"
        />
        {Array.from({ length: sets }, (_, i) => sets - i).map((n) => (
          <path
            key={n}
            d={leaf(n * 1.35)}
            fill={['#efe9d8', '#ecd977', '#e6a7b0'][(n + 2) % 3]}
            stroke="#2b2a1a"
            strokeOpacity=".35"
            strokeWidth=".6"
          />
        ))}
      </svg>
    </>
  );
});
