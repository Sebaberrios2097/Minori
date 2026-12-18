export type PaintCircle = { x: number; y: number; radius: number };
export type PaintFrame = { head: PaintCircle; tail: PaintCircle };
export const PAINT_DURATION_MS = 460;

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const ease = (value: number) => 1 - (1 - clamp(value)) ** 3;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixCircle = (a: PaintCircle, b: PaintCircle, t: number): PaintCircle => ({
  x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), radius: mix(a.radius, b.radius, t),
});

export const restingPaint = (circle: PaintCircle): PaintFrame => ({ head: { ...circle }, tail: { ...circle } });

/** The front advances first; the lagging lobe thins and catches up, including on interrupted navigation. */
export function getPaintFrame(start: PaintFrame, destination: PaintCircle, progress: number): PaintFrame {
  const t = clamp(progress);
  if (t === 0) return start;
  if (t === 1) return restingPaint(destination);
  const head = mixCircle(start.head, destination, ease(t / .82));
  const tail = mixCircle(start.tail, destination, ease((t - .19) / .81));
  const separation = Math.hypot(head.x - tail.x, head.y - tail.y);
  const maxStretch = 85;
  if (separation > maxStretch) {
    tail.x = head.x + (tail.x - head.x) * maxStretch / separation;
    tail.y = head.y + (tail.y - head.y) * maxStretch / separation;
  }
  const strain = Math.min(separation / maxStretch, 1) * Math.sin(Math.PI * t);
  head.radius *= 1 - .08 * strain;
  tail.radius *= 1 - .56 * strain;
  return { head, tail };
}

const n = (v: number) => Number(v.toFixed(2));
function circlePath({ x, y, radius: r }: PaintCircle) {
  return `M ${n(x + r)} ${n(y)} A ${n(r)} ${n(r)} 0 1 0 ${n(x - r)} ${n(y)} A ${n(r)} ${n(r)} 0 1 0 ${n(x + r)} ${n(y)} Z`;
}

/** One closed organic outline in local track coordinates, using a narrowed Bézier neck between circular ends. */
export function getPaintBlobPath({ head, tail }: PaintFrame): string {
  const d = Math.hypot(head.x - tail.x, head.y - tail.y);
  if (d < .75) return circlePath(head);
  const ux = (head.x - tail.x) / d, uy = (head.y - tail.y) / d;
  const point = (x: number, y: number) => `${n(tail.x + x * ux - y * uy)} ${n(tail.y + x * uy + y * ux)}`;
  const rt = tail.radius, rh = head.radius;
  const strain = clamp(d / 85);
  const neck = Math.min(rt, rh) * (1 - .62 * strain);
  const k = .55228475; // cubic approximation of a quarter-circle
  return [
    `M ${point(0, -rt)}`,
    `C ${point(d * .18, -rt)} ${point(d * .29, -neck)} ${point(d * .50, -neck)}`,
    `C ${point(d * .71, -neck)} ${point(d * .82, -rh)} ${point(d, -rh)}`,
    `C ${point(d + k * rh, -rh)} ${point(d + rh, -k * rh)} ${point(d + rh, 0)}`,
    `C ${point(d + rh, k * rh)} ${point(d + k * rh, rh)} ${point(d, rh)}`,
    `C ${point(d * .82, rh)} ${point(d * .71, neck)} ${point(d * .50, neck)}`,
    `C ${point(d * .29, neck)} ${point(d * .18, rt)} ${point(0, rt)}`,
    `C ${point(-k * rt, rt)} ${point(-rt, k * rt)} ${point(-rt, 0)}`,
    `C ${point(-rt, -k * rt)} ${point(-k * rt, -rt)} ${point(0, -rt)}`,
    'Z',
  ].join(' ');
}
