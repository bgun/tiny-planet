// Goldberg polyhedron: dual of an icosahedron subdivided at frequency n.
// Produces 10n² + 2 tiles: 12 pentagons + hexagons. Pure math, no three.js.

export type Vec3 = [number, number, number];

export interface SphereTile {
  id: number;
  /** Unit vector to tile center. */
  center: Vec3;
  /** Unit vectors to polygon corners, counter-clockwise seen from outside. */
  corners: Vec3[];
  /** Neighbor tile ids, in the same angular order as corners. */
  neighbors: number[];
  isPentagon: boolean;
}

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const normalize = (a: Vec3): Vec3 => scale(a, 1 / Math.hypot(a[0], a[1], a[2]));

const icosahedron = (): { verts: Vec3[]; faces: [number, number, number][] } => {
  const t = (1 + Math.sqrt(5)) / 2;
  const verts: Vec3[] = (
    [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
      [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
    ] as Vec3[]
  ).map(normalize);
  const faces: [number, number, number][] = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  return { verts, faces };
};

/** Sort items around `axis` by angle in its tangent plane (counter-clockwise from outside). */
const sortAround = <T,>(axis: Vec3, items: T[], pos: (item: T) => Vec3): T[] => {
  const ref: Vec3 = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = normalize(cross(ref, axis));
  const w = cross(axis, u);
  const angle = (item: T) => {
    const d = sub(pos(item), axis);
    return Math.atan2(dot(d, w), dot(d, u));
  };
  return [...items].sort((a, b) => angle(a) - angle(b));
};

export const buildHexSphere = (n: number): SphereTile[] => {
  const { verts: ico, faces: icoFaces } = icosahedron();
  const points: Vec3[] = [];
  const index = new Map<string, number>();
  const pointId = (p: Vec3) => {
    const key = p.map((c) => c.toFixed(6)).join(',');
    let id = index.get(key);
    if (id === undefined) {
      id = points.length;
      points.push(p);
      index.set(key, id);
    }
    return id;
  };

  // Subdivide each icosahedron face into n² triangles on the sphere.
  const triangles: [number, number, number][] = [];
  for (const [ia, ib, ic] of icoFaces) {
    const [A, B, C] = [ico[ia], ico[ib], ico[ic]];
    const grid: number[][] = [];
    for (let i = 0; i <= n; i++) {
      grid[i] = [];
      for (let j = 0; j <= n - i; j++) {
        const k = n - i - j;
        const p = add(add(scale(A, k), scale(B, i)), scale(C, j));
        grid[i][j] = pointId(normalize(p));
      }
    }
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n - i; j++) {
        triangles.push([grid[i][j], grid[i + 1][j], grid[i][j + 1]]);
        if (j < n - i - 1) triangles.push([grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]]);
      }
    }
  }

  // Dual: each point → tile; corners are centroids of the triangles touching it.
  const centroids = triangles.map(([a, b, c]) => normalize(add(add(points[a], points[b]), points[c])));
  const trisOf: number[][] = points.map(() => []);
  const neighborSets: Set<number>[] = points.map(() => new Set());
  triangles.forEach(([a, b, c], t) => {
    for (const [p, q, r] of [[a, b, c], [b, c, a], [c, a, b]]) {
      trisOf[p].push(t);
      neighborSets[p].add(q).add(r);
    }
  });

  return points.map((center, id) => {
    const corners = sortAround(center, trisOf[id], (t) => centroids[t]).map((t) => centroids[t]);
    const neighbors = sortAround(center, [...neighborSets[id]], (nb) => points[nb]);
    return { id, center, corners, neighbors, isPentagon: corners.length === 5 };
  });
};

/** Great-circle-ish distance helper for heuristics. */
export const angleBetween = (a: Vec3, b: Vec3) => Math.acos(Math.min(1, Math.max(-1, dot(a, b))));
