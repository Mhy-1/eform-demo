/**
 * The shape of the copies while they are torn off. The perforation gives from its near end to its far one. Behind the
 * place where it is giving, the paper has come up towards the eye and a little down the desk; ahead of it, it still lies.
 */
export const eye = 1500;
/** How far each copy rises. The top one is pulled by the hand, the others come with it. */
export const rise = { white: 66, canary: 44, pink: 24 } as const;
export const drop = 15;
/** The length of paper that is bent at any moment. */
const reach = 250;

export interface Edge {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** How far along the front has to run for the last hole to be behind the bend. */
export const wholeWay = (width: number) => width + reach + 60;

const up = (behind: number) => {
  const u = Math.min(Math.max(behind / reach, 0), 1);
  return u * u * (3 - 2 * u);
};

/** Where the cuts between `count` strips of a sheet are, once the front has come `front` px along the head. */
export function cuts(front: number, from: number, width: number, count: number, height: number): Edge[] {
  const step = width / count;
  const edges: Edge[] = Array.from({ length: count + 1 }, (_, i) => {
    const lifted = up(front - from - i * step);
    return { x: 0, y: drop * lifted, z: height * lifted };
  });
  // Bent paper is no longer than flat paper, so its near end is drawn in towards the part that still holds.
  let x = width;
  for (let i = count; i >= 0; i--) {
    if (i < count) x -= Math.sqrt(step * step - (edges[i]!.z - edges[i + 1]!.z) ** 2);
    edges[i] = { ...edges[i]!, x };
  }
  return edges;
}

/** Lays a strip `width` px wide between two cuts. */
export function between(left: Edge, right: Edge, width: number): string {
  const along = [right.x - left.x, right.y - left.y, right.z - left.z].map((d) => (d / width).toFixed(5));
  return `matrix3d(${along.join(',')},0,0,1,0,0,0,0,1,0,${left.x.toFixed(2)},${left.y.toFixed(2)},${left.z.toFixed(2)},1)`;
}
