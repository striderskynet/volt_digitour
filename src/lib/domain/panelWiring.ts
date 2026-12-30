import type { CatalogPort, DiagramNode, Edge, Project } from '../types';
import { portLabel } from './catalog';
import { portsOf } from './geometry';
import { KINDS, portColor } from './kinds';
import {
  PANEL_PORT_DOT_OFFSET,
  PANEL_SLOT,
  PANEL_WIRE_LANE,
  mountedBoardId,
  panelDeviceWidth,
  type PanelLayout
} from './panels';

export interface PanelPortView {
  node: DiagramNode;
  port: CatalogPort;
  boardId: string;
  row: number;
  x: number;
  y: number;
  color: string;
  label: string;
  connected: boolean;
}

export interface PanelWireView {
  edge: Edge;
  from: PanelPortView;
  to: PanelPortView;
  path: string;
  color: string;
}

type PanelProject = Pick<Project, 'nodes' | 'edges' | 'board' | 'additionalBoards' | 'settings' | 'custom'>;

export function panelPortKey(nodeId: string, portId: string): string {
  return `${nodeId}:${portId}`;
}

/** Terminal positions for every mounted device, laid out in the strip under its modules. */
export function panelPortViews(project: PanelProject, layout: PanelLayout): PanelPortView[] {
  const connected = new Set<string>();
  for (const edge of project.edges) {
    connected.add(panelPortKey(edge.from.node, edge.from.port));
    connected.add(panelPortKey(edge.to.node, edge.to.port));
  }
  const views: PanelPortView[] = [];
  for (const node of project.nodes) {
    if (!node.mount || node.modules <= 0) continue;
    const boardId = mountedBoardId(project, node);
    if (!boardId) continue;
    const board = layout.boards.find(item => item.board.id === boardId);
    const row = board?.rows[node.mount.row];
    if (!board || !row) continue;
    const ports = portsOf(project, node);
    if (!ports.length) continue;
    const width = panelDeviceWidth(node);
    const x0 = board.x + board.contentX + node.mount.col * PANEL_SLOT;
    const y = board.y + row.terminalY + PANEL_PORT_DOT_OFFSET;
    ports.forEach((port, index) => {
      views.push({
        node,
        port,
        boardId,
        row: node.mount!.row,
        x: x0 + ((index + 0.5) / ports.length) * width,
        y,
        color: portColor(port),
        label: portLabel(port),
        connected: connected.has(panelPortKey(node.id, port.id))
      });
    });
  }
  return views;
}

// shortcut: panel wires only join devices mounted in the same board row; cross-row links stay schematic-only, add a real orthogonal router when multi-row panels need wiring.
/** Orthogonal panel wires: each one drops to its own lane under the row. */
export function panelWireViews(project: PanelProject, layout: PanelLayout): PanelWireView[] {
  const ports = panelPortViews(project, layout);
  const byKey = new Map(ports.map(view => [panelPortKey(view.node.id, view.port.id), view]));
  const laneCounters = new Map<string, number>();
  const views: PanelWireView[] = [];
  for (const edge of project.edges) {
    const from = byKey.get(panelPortKey(edge.from.node, edge.from.port));
    const to = byKey.get(panelPortKey(edge.to.node, edge.to.port));
    if (!from || !to || from.boardId !== to.boardId || from.row !== to.row) continue;
    const board = layout.boards.find(item => item.board.id === from.boardId);
    const row = board?.rows[from.row];
    if (!board || !row) continue;
    const key = `${from.boardId}:${from.row}`;
    const lane = laneCounters.get(key) ?? 0;
    laneCounters.set(key, lane + 1);
    const laneY = board.y + row.wireTop + (lane % Math.max(1, row.wireLanes)) * PANEL_WIRE_LANE;
    const path = `M${from.x},${from.y} V${laneY} H${to.x} V${to.y}`;
    views.push({ edge, from, to, path, color: KINDS[edge.kind]?.color ?? '#64748b' });
  }
  return views;
}

export function panelWirePreviewPath(start: { x: number; y: number }, end: { x: number; y: number }): string {
  return `M${start.x},${start.y} V${start.y + 10} H${end.x} V${end.y}`;
}
