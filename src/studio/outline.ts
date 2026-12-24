/** The holes sit on one grid across all three sheets, so widths and offsets are whole steps of it. */
export const pitch = 8;
const hole = 1.5;
export const snap = (width: number) => Math.round(width / pitch) * pitch;

/** The same place along the head always tears the same way, on both sides of the line and on every sheet. */
function ragged(place: number): number {
  const wave = Math.sin(place * 127.1 + 11.7) * 43758.5453;
  return (wave - Math.floor(wave) - 0.5) * 1.1;
}

/**
 * The perforation from left to right, `from` being where on the head it starts. The sheet and its stub are cut along
 * the same line, so together they close up to a row of round holes, and apart each keeps its half.
 */
function perforation(width: number, from: number, side: 'sheet' | 'stub'): string {
  const sweep = side === 'stub' ? 1 : 0;
  const first = Math.round(from / pitch);
  let line = `M0,${ragged(first).toFixed(2)}`;
  for (let i = 0; i < Math.floor(width / pitch); i++) {
    const x = i * pitch + pitch / 2;
    const at = first + i;
    line +=
      `L${x - hole - 1},${ragged(at + 0.3).toFixed(2)}L${x - hole},0A${hole},${hole} 0 0 ${sweep} ${x + hole},0` +
      `L${x + hole + 1},${ragged(at + 0.6).toFixed(2)}`;
  }
  return `${line}L${width},${ragged(first + Math.floor(width / pitch)).toFixed(2)}`;
}

/** A sheet seen from above. The far bottom corner has come up by `curl`, the near one a little. */
export function sheetOutline(width: number, height: number, from: number, curl: number): string {
  const side = Math.min(240, height * 0.34);
  const foot = Math.min(300, width * 0.55);
  const near = curl * 0.2;
  return (
    perforation(width, from, 'sheet') +
    `L${width},${height - side}` +
    `C${width},${height - side * 0.45} ${width - curl * 0.15},${height - side * 0.2} ${width - curl * 0.72},${height - curl * 1.05}` +
    `C${width - foot * 0.22},${height - curl * 0.35} ${width - foot * 0.55},${height} ${width - foot},${height}` +
    `L${width * 0.24},${height}C${width * 0.14},${height} ${width * 0.05},${height - near * 0.3} ${near * 0.4},${height - near}` +
    `L0,${height - side * 0.5}Z`
  );
}

export const stubOutline = (width: number, height: number, from: number) =>
  `${perforation(width, from, 'stub')}L${width},${-height}L0,${-height}Z`;
