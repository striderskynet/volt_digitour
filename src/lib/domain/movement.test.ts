import { describe, expect, it } from 'vitest';
import { makeTemplate } from './templates';
import { moveSelectedNodes, selectedRoutes } from './movement';
import type { NodeOrigin } from './movement';

describe('group movement', () => {
  it('moves nodes together and shifts their internal wire routing', () => {
    const project = makeTemplate('solar');
    const pv = project.nodes.find(node => node.tag === 'PV01')!;
    const inverter = project.nodes.find(node => node.tag === 'OND01')!;
    const edge = project.edges.find(item => item.from.node === pv.id && item.to.node === inverter.id)!;
    edge.routing = { tracks: [{ axis: 'y', value: 80 }, { axis: 'x', value: 400 }, { axis: 'y', value: 180 }] };
    const originals: NodeOrigin[] = [
      { id: pv.id, x: pv.x, y: pv.y },
      { id: inverter.id, x: inverter.x, y: inverter.y }
    ];
    const routes = selectedRoutes(project, originals.map(node => node.id));
    expect(routes).toHaveLength(1);
    moveSelectedNodes(project, originals, routes, 20, 40);
    expect(pv.x).toBe(originals[0].x + 20);
    expect(pv.y).toBe(originals[0].y + 40);
    expect(inverter.x).toBe(originals[1].x + 20);
    expect(edge.routing?.tracks).toEqual([{ axis: 'y', value: 120 }, { axis: 'x', value: 420 }, { axis: 'y', value: 220 }]);
  });

  it('only shifts routes whose two endpoints are selected', () => {
    const project = makeTemplate('solar');
    const pv = project.nodes.find(node => node.tag === 'PV01')!;
    const inverter = project.nodes.find(node => node.tag === 'OND01')!;
    const edge = project.edges.find(item => item.from.node === pv.id && item.to.node === inverter.id)!;
    edge.routing = { tracks: [{ axis: 'y', value: 80 }, { axis: 'x', value: 400 }, { axis: 'y', value: 180 }] };
    expect(selectedRoutes(project, [pv.id])).toHaveLength(0);
    expect(selectedRoutes(project, [pv.id, inverter.id])).toHaveLength(1);
  });

  it('clamps movement to the supported coordinate range', () => {
    const project = makeTemplate('home');
    const node = project.nodes[0];
    const originals: NodeOrigin[] = [{ id: node.id, x: node.x, y: node.y }];
    moveSelectedNodes(project, originals, [], 500000, 500000);
    expect(node.x).toBe(100000);
    expect(node.y).toBe(100000);
    moveSelectedNodes(project, [{ id: node.id, x: node.x, y: node.y }], [], -9999999, -9999999);
    expect(node.x).toBe(-100000);
    expect(node.y).toBe(-100000);
  });
});
