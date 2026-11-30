// Occupancy grid + A* path planner used by the mock vehicle.
// Mirrors the A* approach planned for the ROS 2 navigation stack so the app
// can be demoed end-to-end before the simulation is wired up.

import { PLAN } from './floorplan';

export const RESOLUTION = 0.1; // metres per cell

export function createGrid(plan = PLAN, inflation = 0.2, resolution = RESOLUTION) {
  const cols = Math.round(plan.width / resolution);
  const rows = Math.round(plan.height / resolution);
  const cells = new Uint8Array(cols * rows);
  const grid = { cols, rows, resolution, cells, inflation };

  const half = plan.wallThickness / 2;
  for (const [x1, y1, x2, y2] of plan.walls) {
    markRect(grid, Math.min(x1, x2) - half, Math.min(y1, y2) - half,
      Math.abs(x2 - x1) + 2 * half, Math.abs(y2 - y1) + 2 * half, inflation);
  }
  for (const f of plan.furniture) markRect(grid, f.x, f.y, f.w, f.h, inflation);
  return grid;
}

export function cloneGrid(grid) {
  return { ...grid, cells: new Uint8Array(grid.cells) };
}

export function markRect(grid, x, y, w, h, pad = 0, value = 1) {
  const r = grid.resolution;
  const c0 = Math.max(0, Math.floor((x - pad) / r));
  const c1 = Math.min(grid.cols - 1, Math.ceil((x + w + pad) / r) - 1);
  const r0 = Math.max(0, Math.floor((y - pad) / r));
  const r1 = Math.min(grid.rows - 1, Math.ceil((y + h + pad) / r) - 1);
  for (let j = r0; j <= r1; j++) for (let i = c0; i <= c1; i++) grid.cells[j * grid.cols + i] = value;
}

export function markCircle(grid, cx, cy, radius, value = 1) {
  const r = grid.resolution;
  const c0 = Math.max(0, Math.floor((cx - radius) / r));
  const c1 = Math.min(grid.cols - 1, Math.ceil((cx + radius) / r));
  const r0 = Math.max(0, Math.floor((cy - radius) / r));
  const r1 = Math.min(grid.rows - 1, Math.ceil((cy + radius) / r));
  for (let j = r0; j <= r1; j++) {
    for (let i = c0; i <= c1; i++) {
      const px = (i + 0.5) * r, py = (j + 0.5) * r;
      if ((px - cx) ** 2 + (py - cy) ** 2 <= radius * radius) grid.cells[j * grid.cols + i] = value;
    }
  }
}

export function isFree(grid, x, y) {
  const i = Math.floor(x / grid.resolution);
  const j = Math.floor(y / grid.resolution);
  if (i < 0 || j < 0 || i >= grid.cols || j >= grid.rows) return false;
  return grid.cells[j * grid.cols + i] === 0;
}

// Nearest free cell centre to (x, y), searching outward in rings.
export function nearestFree(grid, x, y, maxRadius = 1.5) {
  if (isFree(grid, x, y)) return { x, y };
  const r = grid.resolution;
  const steps = Math.ceil(maxRadius / r);
  for (let d = 1; d <= steps; d++) {
    let best = null, bestDist = Infinity;
    for (let dj = -d; dj <= d; dj++) {
      for (let di = -d; di <= d; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== d) continue;
        const px = x + di * r, py = y + dj * r;
        if (isFree(grid, px, py)) {
          const dist = di * di + dj * dj;
          if (dist < bestDist) { bestDist = dist; best = { x: px, y: py }; }
        }
      }
    }
    if (best) return best;
  }
  return null;
}

// Binary heap keyed on f-score.
class MinHeap {
  constructor() { this.items = []; }
  get size() { return this.items.length; }
  push(node, f) {
    const a = this.items; a.push([f, node]);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]]; i = p;
    }
  }
  pop() {
    const a = this.items; const top = a[0]; const last = a.pop();
    if (a.length) {
      a[0] = last; let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]]; i = m;
      }
    }
    return top[1];
  }
}

const NEIGHBOURS = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
];

// Returns a list of {x, y} waypoints in metres, or null when unreachable.
export function findPath(grid, start, goal) {
  const s = nearestFree(grid, start.x, start.y);
  const g = nearestFree(grid, goal.x, goal.y);
  if (!s || !g) return null;

  const { cols, rows, resolution: res, cells } = grid;
  const si = Math.floor(s.x / res), sj = Math.floor(s.y / res);
  const gi = Math.floor(g.x / res), gj = Math.floor(g.y / res);
  const startIdx = sj * cols + si, goalIdx = gj * cols + gi;

  const gScore = new Float32Array(cols * rows).fill(Infinity);
  const came = new Int32Array(cols * rows).fill(-1);
  const closed = new Uint8Array(cols * rows);
  const h = (i, j) => {
    const dx = Math.abs(i - gi), dy = Math.abs(j - gj);
    return (dx + dy) + (Math.SQRT2 - 2) * Math.min(dx, dy); // octile
  };

  const open = new MinHeap();
  gScore[startIdx] = 0;
  open.push(startIdx, h(si, sj));

  while (open.size) {
    const cur = open.pop();
    if (closed[cur]) continue;
    if (cur === goalIdx) break;
    closed[cur] = 1;
    const ci = cur % cols, cj = (cur - ci) / cols;
    for (const [di, dj, cost] of NEIGHBOURS) {
      const ni = ci + di, nj = cj + dj;
      if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) continue;
      const n = nj * cols + ni;
      if (cells[n] || closed[n]) continue;
      // no corner cutting
      if (di && dj && (cells[cj * cols + ni] || cells[nj * cols + ci])) continue;
      const tentative = gScore[cur] + cost;
      if (tentative < gScore[n]) {
        gScore[n] = tentative; came[n] = cur;
        open.push(n, tentative + h(ni, nj));
      }
    }
  }
  if (startIdx !== goalIdx && came[goalIdx] === -1) return null;

  const cellsPath = [];
  for (let c = goalIdx; c !== -1; c = c === startIdx ? -1 : came[c]) cellsPath.push(c);
  cellsPath.reverse();
  const pts = cellsPath.map((c) => {
    const i = c % cols, j = (c - i) / cols;
    return { x: (i + 0.5) * res, y: (j + 0.5) * res };
  });
  pts[0] = { x: start.x, y: start.y };
  pts[pts.length - 1] = { x: g.x, y: g.y };
  return smoothPath(grid, pts);
}

export function lineOfSight(grid, a, b) {
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const steps = Math.ceil(dist / (grid.resolution / 2));
  for (let k = 1; k < steps; k++) {
    const t = k / steps;
    if (!isFree(grid, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) return false;
  }
  return true;
}

// Greedy string-pulling: drop waypoints that have direct line of sight.
export function smoothPath(grid, pts) {
  if (pts.length <= 2) return pts;
  const out = [pts[0]];
  let anchor = 0;
  while (anchor < pts.length - 1) {
    let next = pts.length - 1;
    while (next > anchor + 1 && !lineOfSight(grid, pts[anchor], pts[next])) next--;
    out.push(pts[next]);
    anchor = next;
  }
  return out;
}

export function pathLength(pts) {
  let d = 0;
  for (let k = 1; k < pts.length; k++) d += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y);
  return d;
}

// Simulated LiDAR: cast `count` rays around the vehicle against an
// un-inflated grid. Returns [{angle, range, x, y}].
export function castScan(grid, pose, count = 72, maxRange = 6) {
  const out = [];
  const step = grid.resolution / 2;
  for (let k = 0; k < count; k++) {
    const angle = (k / count) * Math.PI * 2 - Math.PI;
    const a = pose.theta + angle;
    const dx = Math.cos(a), dy = Math.sin(a);
    let r = 0.05;
    while (r < maxRange && isFree(grid, pose.x + dx * r, pose.y + dy * r)) r += step;
    out.push({ angle, range: r, x: pose.x + dx * r, y: pose.y + dy * r, hit: r < maxRange });
  }
  return out;
}

export function cellAt(grid, x, y) {
  const i = Math.floor(x / grid.resolution);
  const j = Math.floor(y / grid.resolution);
  if (i < 0 || j < 0 || i >= grid.cols || j >= grid.rows) return 255;
  return grid.cells[j * grid.cols + i];
}

// Simulated forward camera: for each column, how far to the wall and to the
// first object in front of it (furniture = 1, dynamic obstacle = 2).
// Returns [{ angle, wall, obj, kind }].
export function castView(wallGrid, objGrid, pose, fov = 1.2, count = 48, maxRange = 8) {
  const out = [];
  const step = 0.04;
  for (let k = 0; k < count; k++) {
    const angle = -fov / 2 + ((k + 0.5) / count) * fov;
    const a = pose.theta + angle;
    const dx = Math.cos(a), dy = Math.sin(a);
    let obj = null, kind = 0, r = 0.05;
    for (; r < maxRange; r += step) {
      const x = pose.x + dx * r, y = pose.y + dy * r;
      if (cellAt(wallGrid, x, y)) break;
      if (obj == null) {
        const c = cellAt(objGrid, x, y);
        if (c) { obj = r; kind = c; }
      }
    }
    out.push({ angle, wall: r, obj, kind });
  }
  return out;
}
