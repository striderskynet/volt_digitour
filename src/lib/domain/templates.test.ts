import { describe, expect, it } from 'vitest';
import { makeTemplate, MAIN_BOARD_ID } from './templates';
import { portsOf } from './geometry';
import type { Project } from '../types';

function expectValidPorts(project: Project): void {
  for (const edge of project.edges) {
    const from = project.nodes.find(node => node.id === edge.from.node);
    const to = project.nodes.find(node => node.id === edge.to.node);
    expect(from).toBeTruthy();
    expect(to).toBeTruthy();
    expect(portsOf(project, from).some(port => port.id === edge.from.port)).toBe(true);
    expect(portsOf(project, to).some(port => port.id === edge.to.port)).toBe(true);
  }
}

describe('starter templates', () => {
  it('builds the solar installation', () => {
    const project = makeTemplate('solar');
    expect(project.format).toBe('volt-studio');
    expect(project.version).toBe(1);
    expect(project.board.id).toBe(MAIN_BOARD_ID);
    expect(project.nodes).toHaveLength(13);
    expect(project.edges).toHaveLength(12);
    expect(project.zones).toHaveLength(3);
    expectValidPorts(project);
    expect(project.nodes.filter(node => node.mount).map(node => node.mount!.row)).toEqual([0, 0, 0, 0, 2]);
  });

  it('builds the home, panel and network starters', () => {
    const home = makeTemplate('home');
    expect(home.nodes).toHaveLength(9);
    expect(home.edges).toHaveLength(8);
    expect(home.zones).toHaveLength(2);
    expectValidPorts(home);

    const panel = makeTemplate('panel');
    expect(panel.nodes).toHaveLength(8);
    expect(panel.nodes.every(node => node.mount !== null)).toBe(true);
    expect(panel.nodes.filter(node => node.mount?.row === 1)).toHaveLength(4);

    const network = makeTemplate('network');
    expect(network.nodes).toHaveLength(11);
    expect(network.edges).toHaveLength(10);
    expect(network.zones).toHaveLength(2);
    expect(network.nodes.every(node => node.props.hostname)).toBe(true);
    expect(network.edges.filter(edge => edge.kind === 'wifi')).toHaveLength(3);
    expectValidPorts(network);
  });

  it('starts from a blank project without sharing mutable defaults', () => {
    const first = makeTemplate('blank');
    const second = makeTemplate('blank');
    expect(first.nodes).toHaveLength(0);
    expect(first.edges).toHaveLength(0);
    expect(first.id).not.toBe(second.id);
    first.nodes.push({ id: 'x', type: 'grid_1p', x: 0, y: 0, label: '', tag: '', props: {}, modules: 0, mount: null });
    expect(second.nodes).toHaveLength(0);
  });
});
