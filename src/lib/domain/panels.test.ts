import { describe, expect, it } from 'vitest';
import { alignedZone, canMount, firstMount, panelDropTarget, panelLayout, panelBounds } from './panels';
import { makeTemplate } from './templates';
import { makeNode } from './nodes';
import type { Project } from '../types';

describe('DIN panel layout and mounting', () => {
  it('computes a deterministic board grid', () => {
    const project = makeTemplate('blank');
    const layout = panelLayout(project);
    expect(layout.boards).toHaveLength(1);
    const board = layout.boards[0];
    expect(board.w).toBe(18 * 44 + 56);
    expect(board.rows).toHaveLength(3);
    expect(board.rows[0].railY).toBeLessThan(board.rows[0].deviceY + 20);
    expect(board.rows[1].deviceY).toBeGreaterThan(board.rows[0].deviceY);
    expect(panelBounds(project).w).toBe(layout.w);
    expect(layout.h).toBeGreaterThan(0);
  });

  it('detects overlaps at half-module precision', () => {
    const project = makeTemplate('blank');
    const first = makeNode(project, 'mcb_1p', 0, 0, { mount: { row: 0, col: 0 }, modules: 2 });
    project.nodes.push(first);
    expect(canMount(project, { modules: 1 }, 0, 0, 'other', project.board.id)).toBe(false);
    expect(canMount(project, { modules: 1 }, 0, 1.5, 'other', project.board.id)).toBe(false);
    expect(canMount(project, { modules: 1 }, 0, 2, 'other', project.board.id)).toBe(true);
    expect(canMount(project, { modules: 1 }, 1, 0, 'other', project.board.id)).toBe(true);
    expect(canMount(project, { modules: 2 }, 0, 1.5, 'other', project.board.id)).toBe(false);
    expect(canMount(project, { modules: 2 }, 0, 2.5, 'other', project.board.id)).toBe(true);
    expect(canMount(project, { modules: 1 }, 0, 1.5, first.id, project.board.id)).toBe(true);
    expect(canMount(project, { modules: 1 }, 0, 17.5, 'x', project.board.id)).toBe(false);
  });

  it('finds the first free slot and honours the candidate width', () => {
    const project = makeTemplate('blank');
    const node = makeNode(project, 'mcb_1p', 0, 0, { mount: { row: 0, col: 0 } });
    project.nodes.push(node);
    expect(firstMount(project, { modules: 1 })).toEqual({ row: 0, col: 1 });
    expect(firstMount(project, { modules: 2 })).toEqual({ row: 0, col: 1 });
    expect(firstMount(project, { modules: 3 })).toEqual({ row: 0, col: 1 });
    node.modules = 18;
    expect(firstMount(project, { modules: 1 })).toEqual({ row: 1, col: 0 });
  });

  it('resolves rail and reserve drop targets', () => {
    const project = makeTemplate('blank');
    const layout = panelLayout(project);
    const board = layout.boards[0];
    const row = board.rows[0];
    const point = { x: board.x + board.contentX + 44 * 3, y: row.deviceY + 30 };
    const target = panelDropTarget(project, point, { modules: 2 });
    expect(target).toMatchObject({ area: 'board', boardId: project.board.id, row: 0, valid: true });
    if (target?.area === 'board') expect(target.col).toBe(2);

    const mounted = makeNode(project, 'mcb_1p', 0, 0, { mount: { row: 0, col: 2 } });
    project.nodes.push(mounted);
    const blocked = panelDropTarget(project, point, { modules: 2 });
    expect(blocked).toMatchObject({ area: 'board', valid: false });
    const ignoring = panelDropTarget(project, point, { modules: 2, ignoreId: mounted.id });
    expect(ignoring).toMatchObject({ area: 'board', valid: true });

    expect(panelDropTarget(project, { x: 100, y: layout.reserveTop + 5 }, { modules: 1 })).toEqual({ area: 'reserve', valid: true });
    expect(panelDropTarget(project, { x: -500, y: -500 }, { modules: 1 })).toBeNull();
    expect(panelDropTarget(project, point, { modules: 0 })).toMatchObject({ area: 'board', valid: false });
  });

  it('aligns zones to the grid without shrinking below the minimum', () => {
    const zone = alignedZone({ id: 'z', label: 'Zone', x: 13, y: 27, width: 95, height: 63, color: '#eaf1fb' });
    expect(zone).toMatchObject({ x: 20, y: 20, width: 80, height: 80 });
    const tiny = alignedZone({ ...zone, x: 0, y: 0, width: 61, height: 61 });
    expect(tiny.width).toBeGreaterThanOrEqual(60);
    expect(tiny.height).toBeGreaterThanOrEqual(60);
  });

  it('handles layouts with additional boards and a loose reserve', () => {
    const project = makeTemplate('blank') as Project;
    project.settings.panelColumns = 2;
    project.additionalBoards.push({ ...project.board, id: 'board_2', name: 'Board 2' });
    const loose = makeNode(project, 'mcb_1p', 0, 0);
    project.nodes.push(loose);
    const layout = panelLayout(project);
    expect(layout.boards).toHaveLength(2);
    expect(layout.boards[1].x).toBeGreaterThan(layout.boards[0].w);
    expect(layout.loose).toHaveLength(1);
    expect(layout.looseBoxes).toHaveLength(1);
    expect(layout.h).toBeGreaterThan(layout.boards[0].h + 44);
  });
});
