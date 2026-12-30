import { describe, expect, it } from 'vitest';
import type { Edge, Project } from '../types';
import { makeTemplate } from './templates';
import { makeNode } from './nodes';
import { panelLayout } from './panels';
import { panelPortKey, panelPortViews, panelWireViews } from './panelWiring';
import { portsOf } from './geometry';
import { normalizeNodePorts } from './ports';
import { validateProject } from './validate';

function wire(id: string, fromNode: string, fromPort: string, toNode: string, toPort: string): Edge {
  return {
    id,
    from: { node: fromNode, port: fromPort },
    to: { node: toNode, port: toPort },
    kind: 'ac',
    label: '',
    section: '',
    cable: '',
    speed: '',
    route: 'auto',
    offset: 0
  };
}

function oneRow(): Project {
  const project = makeTemplate('blank');
  project.board.rows = 1;
  project.board.rowLabels = ['Row 1'];
  return project;
}

describe('per-device terminals', () => {
  it('uses a node terminal override and falls back to the catalog when reset', () => {
    const project = oneRow();
    const node = makeNode(project, 'mcb_1p', 0, 0, {
      props: { ports: [{ id: 'L', label: 'Linea', labelEs: 'Línea', side: 'top', kind: 'ac' }] }
    });
    project.nodes.push(node);
    expect(portsOf(project, node).map(port => port.id)).toEqual(['L']);
    node.props.ports = [];
    expect(portsOf(project, node)).toEqual([]);
    delete node.props.ports;
    expect(portsOf(project, node).map(port => port.id)).toEqual(['in', 'out']);
  });

  it('sanitises custom terminals and rejects duplicates or bad ids', () => {
    expect(normalizeNodePorts(undefined)).toBeUndefined();
    expect(normalizeNodePorts([])).toEqual([]);
    expect(normalizeNodePorts([{ id: 'L', label: 'Line', side: 'top', kind: 'ac' }])).toEqual([
      { id: 'L', label: 'Line', labelEs: 'Line', side: 'top', kind: 'ac' }
    ]);
    expect(normalizeNodePorts([{ id: 'x', label: 'X', side: 'nope', kind: 'nope' }])?.[0]).toMatchObject({ side: 'top', kind: 'any' });
    expect(() => normalizeNodePorts([{ id: 'x' }, { id: 'x' }])).toThrow();
    expect(() => normalizeNodePorts([{ id: 'bad id' }])).toThrow();
  });

  it('keeps custom terminals through project validation', () => {
    const project = oneRow();
    const node = makeNode(project, 'mcb_1p', 0, 0, {
      props: { ports: [{ id: 'L', label: 'Linea', labelEs: 'Línea', side: 'top', kind: 'ac' }] }
    });
    project.nodes.push(node);
    const valid = validateProject(JSON.parse(JSON.stringify(project)) as Project);
    expect(valid.nodes[0].props.ports).toEqual([{ id: 'L', label: 'Linea', labelEs: 'Línea', side: 'top', kind: 'ac' }]);
  });
});

describe('panel wiring', () => {
  it('places terminals in the strip and routes internal wires below the devices', () => {
    const project = oneRow();
    const a = makeNode(project, 'mcb_1p', 0, 0, { mount: { row: 0, col: 0 } });
    const b = makeNode(project, 'mcb_1p', 0, 0, { mount: { row: 0, col: 2 } });
    const c = makeNode(project, 'mcb_1p', 0, 0, { mount: { row: 0, col: 4 } });
    const d = makeNode(project, 'mcb_1p', 0, 0, { mount: { row: 0, col: 6 } });
    const external = makeNode(project, 'mcb_1p', 0, 0);
    project.nodes.push(a, b, c, d, external);
    const before = panelLayout(project);
    expect(before.boards[0].rows[0].wireLanes).toBe(2);
    project.edges.push(
      wire('e1', a.id, 'out', b.id, 'in'),
      wire('e2', b.id, 'out', c.id, 'in'),
      wire('e3', c.id, 'out', d.id, 'in'),
      wire('e4', d.id, 'out', external.id, 'in')
    );
    const layout = panelLayout(project);
    const board = layout.boards[0];
    const row = board.rows[0];
    expect(row.wireLanes).toBe(3);
    expect(board.h).toBeGreaterThan(before.boards[0].h);
    const ports = panelPortViews(project, layout);
    expect(ports).toHaveLength(8);
    const byKey = new Map(ports.map(view => [panelPortKey(view.node.id, view.port.id), view]));
    const from = byKey.get(panelPortKey(a.id, 'out'))!;
    expect(from.connected).toBe(true);
    expect(from.y).toBe(board.y + row.terminalY + 16);
    expect(from.x).toBeGreaterThan(board.x + board.contentX);
    const wires = panelWireViews(project, layout);
    expect(wires).toHaveLength(3);
    const laneY = Number(wires[0].path.match(/V([0-9.]+)/)?.[1]);
    expect(laneY).toBeGreaterThanOrEqual(board.y + row.wireTop);
    expect(wires[0].path).toContain(' H');
    expect(wires.some(view => view.edge.id === 'e4')).toBe(false);
  });
});
