import type { Edge, Point, PortSide, Routing, RoutingTrack } from '../types';
import { t } from '../i18n.svelte';

export const MAX_COORD = 1_000_000;
export const MAX_TRACKS = 31;
export const STUB = 20;
const EPSILON = 1e-9;

const DIRECTIONS: Record<PortSide, Point> = {
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 }
};

export interface PortPoint extends Point {
  side: PortSide;
}

export interface RoutingSegment {
  index: number;
  axis: 'x' | 'y';
  value: number;
  from: Point;
  to: Point;
  mid: Point;
  length: number;
}

export interface WireGeometry {
  points: Point[];
  path: string;
  mid: Point;
  horizontal: boolean;
  tracks: RoutingTrack[];
  segments: RoutingSegment[];
  manual: boolean;
}

const invalid = () => new Error(t('Invalid manual routing.'));
const point = (p: Point): Point => ({ x: p.x, y: p.y });

function validNumber(value: unknown, limit = MAX_COORD): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit;
}

export function normalizeRouting(raw: unknown): Routing | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) throw invalid();
  const candidate = raw as { tracks?: unknown };
  if (!Array.isArray(candidate.tracks) || candidate.tracks.length < 1 || candidate.tracks.length > MAX_TRACKS) throw invalid();
  let previous = '';
  const tracks = Array.from(candidate.tracks as unknown[], trackValue => {
    if (!trackValue || typeof trackValue !== 'object' || Array.isArray(trackValue)) throw invalid();
    const track = trackValue as { axis?: unknown; value?: unknown };
    if (!['x', 'y'].includes(String(track.axis)) || track.axis === previous || !validNumber(track.value)) throw invalid();
    previous = String(track.axis);
    return { axis: track.axis as 'x' | 'y', value: Object.is(track.value, -0) ? 0 : track.value };
  });
  return { tracks };
}

function checkedPort(raw: unknown): PortPoint {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw invalid();
  const p = raw as { x?: unknown; y?: unknown; side?: unknown };
  if (!validNumber(p.x) || !validNumber(p.y) || typeof p.side !== 'string' || !Object.prototype.hasOwnProperty.call(DIRECTIONS, p.side)) throw invalid();
  return { x: p.x, y: p.y, side: p.side as PortSide };
}

function autoTracks(start: Point, end: Point, horizontal: boolean, offset: number): RoutingTrack[] {
  const axis = (horizontal ? (start.x + end.x) / 2 : (start.y + end.y) / 2) + offset;
  const tracks: RoutingTrack[] = horizontal
    ? [{ axis: 'y', value: start.y }, { axis: 'x', value: axis }, { axis: 'y', value: end.y }]
    : [{ axis: 'x', value: start.x }, { axis: 'y', value: axis }, { axis: 'x', value: end.x }];
  const startAxis = horizontal ? start.x : start.y;
  const endAxis = horizontal ? end.x : end.y;
  if (tracks[0].value === tracks[2].value && axis >= Math.min(startAxis, endAxis) && axis <= Math.max(startAxis, endAxis)) return [tracks[0]];
  return tracks;
}

function intersection(first: RoutingTrack, second: RoutingTrack): Point {
  return first.axis === 'x' ? { x: first.value, y: second.value } : { x: second.value, y: first.value };
}

const lengthOf = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

function compactPoints(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (!last || p.x !== last.x || p.y !== last.y) out.push(point(p));
  }
  return out;
}

function labelPoint(segments: RoutingSegment[], points: Point[]): Point {
  const center = (segments.length - 1) / 2;
  let chosen: RoutingSegment | null = null;
  for (const segment of segments) {
    if (segment.length <= EPSILON) continue;
    if (
      !chosen ||
      segment.length > chosen.length + EPSILON ||
      (Math.abs(segment.length - chosen.length) <= EPSILON && Math.abs(segment.index - center) < Math.abs(chosen.index - center))
    ) {
      chosen = segment;
    }
  }
  if (chosen) return point(chosen.mid);
  let longest = 0;
  let result: Point = point(points[0] ?? { x: 0, y: 0 });
  for (let i = 1; i < points.length; i++) {
    const length = lengthOf(points[i - 1], points[i]);
    if (length > longest) {
      longest = length;
      result = midpoint(points[i - 1], points[i]);
    }
  }
  return result;
}

export function routeGeometry(startInput: unknown, endInput: unknown, edge: Partial<Edge> = {}): WireGeometry {
  if (!edge || typeof edge !== 'object' || Array.isArray(edge)) throw invalid();
  const start = checkedPort(startInput);
  const end = checkedPort(endInput);
  const ds = DIRECTIONS[start.side];
  const de = DIRECTIONS[end.side];
  const ss = { x: start.x + ds.x * STUB, y: start.y + ds.y * STUB };
  const ee = { x: end.x + de.x * STUB, y: end.y + de.y * STUB };
  const horizontal = edge.route === 'horizontal' || (edge.route !== 'vertical' && ['left', 'right'].includes(start.side));
  const manual = normalizeRouting(edge.routing);
  const offset = edge.offset === undefined ? 0 : edge.offset;
  if (!validNumber(offset)) throw invalid();
  const tracks = manual ? manual.tracks : normalizeRouting({ tracks: autoTracks(ss, ee, horizontal, offset) })!.tracks;
  const first = tracks[0];
  const last = tracks[tracks.length - 1];
  const inner: Point[] = [first.axis === 'x' ? { x: first.value, y: ss.y } : { x: ss.x, y: first.value }];
  for (let i = 1; i < tracks.length; i++) inner.push(intersection(tracks[i - 1], tracks[i]));
  inner.push(last.axis === 'x' ? { x: last.value, y: ee.y } : { x: ee.x, y: last.value });
  const segments: RoutingSegment[] = tracks.map((track, index) => {
    const from = point(inner[index]);
    const to = point(inner[index + 1]);
    return { index, axis: track.axis, value: track.value, from, to, mid: midpoint(from, to), length: lengthOf(from, to) };
  });
  const points = compactPoints([start, ss, ...inner, ee, end]);
  return {
    points,
    path: points.map((p, index) => `${index ? 'L' : 'M'}${p.x},${p.y}`).join(' '),
    mid: labelPoint(segments, points),
    horizontal,
    tracks: tracks.map(track => ({ ...track })),
    segments,
    manual: manual !== null
  };
}

export function shiftedRouting(raw: unknown, dx: number, dy: number): Routing | null {
  const routing = normalizeRouting(raw);
  if (routing === null) return null;
  if (!validNumber(dx) || !validNumber(dy)) throw invalid();
  return normalizeRouting({
    tracks: routing.tracks.map(track => ({ axis: track.axis, value: track.value + (track.axis === 'x' ? dx : dy) }))
  });
}

export function addDetour(current: WireGeometry, index: number, amount = 40): Routing {
  if (!current || !Array.isArray(current.segments) || !Number.isInteger(index) || !validNumber(amount) || amount === 0) throw invalid();
  const routing = normalizeRouting({ tracks: current.tracks })!;
  if (routing.tracks.length + 4 > MAX_TRACKS) throw new Error(t('This connection already contains too many segments.'));
  const segment = current.segments[index];
  const track = routing.tracks[index];
  if (
    !track ||
    !segment ||
    segment.index !== index ||
    segment.axis !== track.axis ||
    segment.from[track.axis] !== track.value ||
    segment.to[track.axis] !== track.value
  ) {
    throw invalid();
  }
  const other: 'x' | 'y' = track.axis === 'x' ? 'y' : 'x';
  const start = segment.from[other];
  const end = segment.to[other];
  if (Math.abs(end - start) <= EPSILON) throw new Error(t('Choose a visible section of the connection.'));
  const split: RoutingTrack[] = [
    { axis: track.axis, value: track.value },
    { axis: other, value: start + (end - start) / 3 },
    { axis: track.axis, value: track.value + amount },
    { axis: other, value: start + ((end - start) * 2) / 3 },
    { axis: track.axis, value: track.value }
  ];
  return normalizeRouting({ tracks: [...routing.tracks.slice(0, index), ...split, ...routing.tracks.slice(index + 1)] })!;
}
