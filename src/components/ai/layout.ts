import type { FlowEdge } from "../../shared/types";

// Where the boxes and arrows of a diagram go. Pure, so it can be tested without a browser.
// Box heights are known only after the text has wrapped, so the caller lays out twice: first for
// the widths, then again with the heights it measured.

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Flow: the edges that leave this box (indexes into `edges`), from left to right. */
  outs: number[];
}

export type Point = [x: number, y: number];

export interface Layout {
  boxes: Box[];
  routes: Point[][];
  /** More than asked for only when many boxes stand side by side. */
  width: number;
  height: number;
}

const GAP = 14; // between boxes side by side, and between lines
const LANE = 12; // each arrow that runs along the side
const MAX_BOX = 280;
const MIN_BOX = 96;

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/**
 * Top to bottom, in rows. Lines run sideways only between two rows, and up or down past a row only
 * at the outer sides, so they never cross a box.
 */
export function layoutFlow(
  ids: string[],
  edges: FlowEdge[],
  width: number,
  heights: number[] = []
): Layout {
  const links = edges.map((e) => ({ from: ids.indexOf(e.from), to: ids.indexOf(e.to) }));

  // An arrow to a box we are still inside of closes a loop. It must not push that box down.
  const back = new Set<number>();
  const order: number[] = []; // every box after all the boxes that lead to it
  const state: Array<"open" | "done" | undefined> = [];
  const visit = (node: number) => {
    state[node] = "open";
    links.forEach((link, i) => {
      if (link.from !== node) return;
      if (state[link.to] === "open") back.add(i);
      else if (!state[link.to]) visit(link.to);
    });
    state[node] = "done";
    order.unshift(node);
  };
  ids.forEach((_, i) => state[i] ?? visit(i));

  const row = ids.map(() => 0);
  for (const node of order) {
    links.forEach((link, i) => {
      if (link.from === node && !back.has(i)) row[link.to] = Math.max(row[link.to], row[node] + 1);
    });
  }
  const rows = Array.from({ length: Math.max(...row) + 1 }, (_, r) =>
    ids.map((_, i) => i).filter((i) => row[i] === r)
  );

  // Arrows to the next row are short. The others go round the side: back up left, further down right.
  const short = (i: number) => row[links[i].to] === row[links[i].from] + 1;
  const left = links.flatMap((link, i) => (row[link.to] <= row[link.from] ? [i] : []));
  const right = links.flatMap((_, i) => (short(i) || left.includes(i) ? [] : [i]));
  const start = left.length * LANE;
  const inner = width - start - right.length * LANE;

  const boxes: Box[] = ids.map(() => ({ x: 0, y: 0, w: 0, h: 0, outs: [] }));
  const middle = (i: number) => boxes[i].x + boxes[i].w / 2;
  const exitX = (i: number) => {
    const { x, w, outs } = boxes[links[i].from];
    return x + (w * (outs.indexOf(i) + 0.5)) / outs.length;
  };
  const mean = (values: number[]) => (values.length ? sum(values) / values.length : width / 2);

  // Left to right: under the arrows that come in, so that fewer lines cross.
  for (const members of rows) {
    const wanted = new Map(
      members.map((m) => [
        m,
        mean(links.flatMap((l, i) => (l.to === m && row[l.from] < row[m] ? [exitX(i)] : []))),
      ])
    );
    members.sort((a, b) => wanted.get(a)! - wanted.get(b)!);
    const slot = Math.max(MIN_BOX + GAP, inner / members.length);
    members.forEach((m, k) => {
      const w = Math.min(MAX_BOX, slot - (members.length > 1 ? GAP : 0));
      boxes[m] = { ...boxes[m], x: start + slot * (k + 0.5) - w / 2, w, h: heights[m] ?? 0 };
    });
    // A box's own arrows, in the order of the boxes they lead to. The next row has no place yet.
    for (const m of members) {
      const side = (i: number) => (left.includes(i) ? -1 : right.includes(i) ? 1 : 0);
      boxes[m].outs = links
        .flatMap((l, i) => (l.from === m ? [i] : []))
        .sort((a, b) => side(a) - side(b));
    }
  }

  // Every arrow that runs sideways in a gap gets a height of its own there. An arrow round the side
  // does so twice: below the box it leaves, and above the box it enters.
  const gaps: Array<Array<{ edge: number; end: "out" | "in" }>> = [[], ...rows.map(() => [])];
  const entryX = (i: number) => {
    const ins = links.flatMap((l, k) => (l.to === links[i].to ? [k] : []));
    const from = (k: number) => (left.includes(k) ? -Infinity : right.includes(k) ? Infinity : exitX(k));
    ins.sort((a, b) => (from(a) === from(b) ? a - b : from(a) - from(b)));
    return middle(links[i].to) + (ins.indexOf(i) - (ins.length - 1) / 2) * GAP;
  };
  links.forEach((link, i) => {
    if (short(i)) {
      if (Math.abs(exitX(i) - entryX(i)) >= 1) gaps[row[link.to]].push({ edge: i, end: "out" });
    } else {
      gaps[row[link.from] + 1].push({ edge: i, end: "out" });
      gaps[row[link.to]].push({ edge: i, end: "in" });
    }
  });

  const gapTop: number[] = [];
  let y = 0;
  rows.forEach((members, r) => {
    gapTop[r] = y;
    y += r === 0 && gaps[0].length === 0 ? 0 : 22 + gaps[r].length * 10;
    for (const m of members) boxes[m].y = y;
    y += Math.max(...members.map((m) => boxes[m].h));
  });
  gapTop[rows.length] = y;
  const lineY = (gap: number, edge: number, end: "out" | "in") =>
    gapTop[gap] + 10 + gaps[gap].findIndex((g) => g.edge === edge && g.end === end) * 10;

  const outer = Math.max(...boxes.map((b) => b.x + b.w));
  const routes = links.map((link, i): Point[] => {
    const from: Point = [exitX(i), boxes[link.from].y + boxes[link.from].h];
    const to: Point = [entryX(i), boxes[link.to].y];
    if (short(i)) {
      if (Math.abs(from[0] - to[0]) < 1) return [from, to];
      const bend = lineY(row[link.to], i, "out");
      return [from, [from[0], bend], [to[0], bend], to];
    }
    const side = left.includes(i)
      ? Math.min(...boxes.map((b) => b.x)) - (left.indexOf(i) + 1) * LANE + 2
      : outer + (right.indexOf(i) + 1) * LANE - 2;
    const below = lineY(row[link.from] + 1, i, "out");
    const above = lineY(row[link.to], i, "in");
    return [from, [from[0], below], [side, below], [side, above], [to[0], above], to];
  });

  return {
    boxes,
    routes,
    width: Math.max(width, outer + right.length * LANE),
    height: y + (gaps[rows.length].length ? 10 + gaps[rows.length].length * 10 : 0),
  };
}

/** A loop, clockwise: down the right column and back up the left one. */
export function layoutCycle(count: number, width: number, heights: number[] = []): Layout {
  const space = 40;
  const w = Math.min(MAX_BOX, (width - space) / 2);
  const center = width / 2;
  const odd = count % 2; // then the first box sits alone, in the middle of the top
  const rowCount = (count + odd) / 2;
  const onRight = (i: number) => i > 0 && i <= (count - odd) / 2;
  const rowOf = (i: number) => (i === 0 ? 0 : onRight(i) ? i - 1 + odd : count - i);

  const h = Array.from({ length: count }, (_, i) => heights[i] ?? 0);
  const rowHeights = Array.from({ length: rowCount }, (_, r) =>
    Math.max(...h.filter((_, i) => rowOf(i) === r))
  );
  const boxes = h.map((height, i): Box => {
    const r = rowOf(i);
    return {
      x: odd && i === 0 ? center - w / 2 : onRight(i) ? center + space / 2 : center - space / 2 - w,
      y: sum(rowHeights.slice(0, r)) + r * space + (rowHeights[r] - height) / 2,
      w,
      h: height,
      outs: [],
    };
  });

  const routes = boxes.map((a, i): Point[] => {
    const b = boxes[(i + 1) % count];
    const [ax, ay, bx, by] = [a.x + w / 2, a.y + a.h / 2, b.x + w / 2, b.y + b.h / 2];
    // The single box on top is joined to both columns round a corner.
    if (odd && i === 0) return [[a.x + w, ay], [bx, ay], [bx, b.y]];
    if (odd && i === count - 1) return [[ax, a.y], [ax, by], [b.x, by]];
    if (ax < bx) return [[a.x + w, ay], [b.x, by]];
    if (ax > bx) return [[a.x, ay], [b.x + w, by]];
    return b.y > a.y ? [[ax, a.y + a.h], [bx, b.y]] : [[ax, a.y], [bx, b.y + b.h]];
  });
  return { boxes, routes, width, height: sum(rowHeights) + (rowCount - 1) * space };
}

/** An SVG path through the points, with round corners. */
export function roundedPath(points: Point[]): string {
  return points
    .map(([x, y], i) => {
      const before = points[i - 1];
      const after = points[i + 1];
      if (!before) return `M${x} ${y}`;
      if (!after) return `L${x} ${y}`;
      const near = ([px, py]: Point): string => {
        const length = Math.hypot(px - x, py - y) || 1;
        const r = Math.min(8, length / 2) / length;
        return `${x + (px - x) * r} ${y + (py - y) * r}`;
      };
      return `L${near(before)}Q${x} ${y} ${near(after)}`;
    })
    .join("");
}
