import { describe, expect, it } from 'vitest';
import { MAX_TRACKS, addDetour, normalizeRouting, routeGeometry, shiftedRouting } from './routing';

const left = { x: 100, y: 100, side: 'left' as const };
const right = { x: 400, y: 220, side: 'right' as const };

describe('orthogonal wire routing', () => {
  it('normalises valid tracks and rejects invalid ones', () => {
    expect(normalizeRouting(null)).toBeNull();
    expect(normalizeRouting({ tracks: [{ axis: 'x', value: 10 }, { axis: 'y', value: -0 }] })).toEqual({
      tracks: [{ axis: 'x', value: 10 }, { axis: 'y', value: 0 }]
    });
    expect(() => normalizeRouting({ tracks: [] })).toThrow();
    expect(() => normalizeRouting({ tracks: [{ axis: 'x', value: 10 }, { axis: 'x', value: 20 }] })).toThrow();
    expect(() => normalizeRouting({ tracks: [{ axis: 'x', value: Infinity }] })).toThrow();
  });

  it('builds an orthogonal path with attachments and a label anchor', () => {
    const geometry = routeGeometry(left, right, {});
    expect(geometry.points.length).toBeGreaterThanOrEqual(4);
    expect(geometry.path.startsWith('M')).toBe(true);
    expect(geometry.path).not.toContain('NaN');
    expect(geometry.manual).toBe(false);
    expect(geometry.tracks.length).toBeGreaterThanOrEqual(1);
    expect(geometry.points[0]).toEqual({ x: left.x, y: left.y });
    expect(geometry.points[geometry.points.length - 1]).toEqual({ x: right.x, y: right.y });
    expect(Number.isFinite(geometry.mid.x) && Number.isFinite(geometry.mid.y)).toBe(true);
  });

  it('keeps manual tracks, shifts them and adds a detour', () => {
    const manual = routeGeometry(left, right, { routing: { tracks: [{ axis: 'y', value: 120 }, { axis: 'x', value: 250 }, { axis: 'y', value: 200 }] } });
    expect(manual.manual).toBe(true);
    expect(manual.tracks).toEqual([{ axis: 'y', value: 120 }, { axis: 'x', value: 250 }, { axis: 'y', value: 200 }]);
    expect(shiftedRouting({ tracks: [{ axis: 'y', value: 120 }, { axis: 'x', value: 250 }] }, 10, 20)).toEqual({
      tracks: [{ axis: 'y', value: 140 }, { axis: 'x', value: 260 }]
    });
    const detour = addDetour(manual, 1, 40);
    expect(detour.tracks).toHaveLength(manual.tracks.length + 4);
    expect(routeGeometry(left, right, { routing: detour }).path).not.toContain('NaN');
    const tooMany = { ...manual, tracks: Array.from({ length: MAX_TRACKS - 3 }, (_, index) => ({ axis: index % 2 ? 'x' as const : 'y' as const, value: 100 + index })) };
    expect(() => addDetour(tooMany, 0, 40)).toThrow();
  });

  it('rejects malformed ports', () => {
    expect(() => routeGeometry({ x: 0, y: 0, side: 'diagonal' }, right, {})).toThrow();
    expect(() => routeGeometry(left, right, { offset: Infinity })).toThrow();
  });
});
