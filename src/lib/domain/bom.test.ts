import { describe, expect, it } from 'vitest';
import { bomRows, buildBomCsv, buildNetworkCsv, csvCell, filterBomRows, filterNetworkNodes, inventoryStats, networkNodes } from './bom';
import { makeTemplate } from './templates';
import type { Project } from '../types';

describe('bill of materials and network inventory', () => {
  it('groups identical equipment and sums represented quantities', () => {
    const project = makeTemplate('home') as Project;
    const socket = project.nodes.find(node => node.type === 'socket_2pe')!;
    socket.props.quantity = 3;
    socket.props.price = '12.50';
    const rows = bomRows(project);
    expect(rows).toHaveLength(7);
    const row = rows.find(item => item.type === 'socket_2pe')!;
    expect(row.quantity).toBe(3);
    expect(row.tags).toEqual(['PC01']);
    expect(row.hasPrice).toBe(true);
    expect(inventoryStats(project)).toMatchObject({ count: 11, networkCount: 0, total: 37.5, priced: 3 });
  });

  it('keeps notes out of the inventory and filters by tag, room or reference', () => {
    const project = makeTemplate('home') as Project;
    project.nodes.push({
      id: 'note_1',
      type: '__note',
      x: 0,
      y: 0,
      label: 'Note',
      tag: '',
      props: { text: 'hidden' },
      modules: 0,
      mount: null
    });
    const rows = bomRows(project);
    expect(rows).toHaveLength(7);
    expect(filterBomRows(rows, 'pc01')).toHaveLength(1);
    expect(filterBomRows(rows, 'living room').length).toBeGreaterThanOrEqual(1);
    expect(filterBomRows(rows, 'nothing-matches')).toHaveLength(0);
  });

  it('lists every non-passive network device separately with its addresses', () => {
    const project = makeTemplate('network') as Project;
    const nodes = networkNodes(project);
    expect(nodes).toHaveLength(11);
    const rows = bomRows(project);
    expect(rows).toHaveLength(11);
    expect(rows.every(row => row.hostname !== '' && row.ip !== '')).toBe(true);
    expect(filterNetworkNodes(nodes, '192.168.10.10', project).map(node => node.tag)).toEqual(['NAS01']);
    expect(filterNetworkNodes(nodes, 'home-gateway', project).map(node => node.tag)).toEqual(['GW01']);
  });

  it('escapes CSV cells and adds a BOM plus spreadsheet-injection protection', () => {
    expect(csvCell('a;b"c')).toBe('"a;b""c"');
    expect(csvCell('=SUM(A1)')).toBe('"\'=SUM(A1)"');
    expect(csvCell('+1')).toBe('"\'+1"');
    const csv = buildBomCsv(makeTemplate('home'));
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.split('\r\n').length).toBe(8);
    expect(csv).toContain('"Component"');
    const networkCsv = buildNetworkCsv(makeTemplate('network'));
    expect(networkCsv.split('\r\n')).toHaveLength(12);
    expect(networkCsv).toContain('"Hostname"');
  });
});
