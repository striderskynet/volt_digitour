import type { CatalogPort, DiagramNode, Edge, Point, PortKind, Project, Rect, WireKind } from '../types';
import { definitionOf } from './catalog';
import { NETWORK_WIRE_KINDS, KINDS, isWireKind } from './kinds';
import { effectivePorts, isNetworkNode, validateNetworkLink } from './network';
import { routeGeometry, type WireGeometry } from './routing';
import { t } from '../i18n.svelte';

export const NODE_W = 180;
export const NODE_H = 100;

export function blankPorts(): CatalogPort[] {
  return [
    { id: 'in', label: 'Input', labelEs: 'Entrada', side: 'top', kind: 'any' },
    { id: 'out', label: 'Output', labelEs: 'Salida', side: 'bottom', kind: 'any' }
  ];
}

export function isNetworkDevice(node: DiagramNode, project: Pick<Project, 'custom'>): boolean {
  return isNetworkNode(node, definitionOf(project, node));
}

export function portsOf(project: Pick<Project, 'custom'>, node: DiagramNode | null | undefined): CatalogPort[] {
  if (!node) return [];
  if (node.type === '__note') return [];
  if (Array.isArray(node.props?.ports)) return node.props.ports.map(port => ({ ...port }));
  const def = definitionOf(project, node);
  if (!def) return blankPorts();
  if (Array.isArray(def.ports)) return effectivePorts(def, node.props);
  return blankPorts();
}

export function nodeSize(node: DiagramNode, project: Pick<Project, 'custom'>): { w: number; h: number } {
  if (node.type === '__note') return { w: node.width || 220, h: node.height || 120 };
  if (isNetworkDevice(node, project)) {
    const ports = portsOf(project, node);
    const count = (side: string) => ports.filter(p => (p.side || 'top') === side).length;
    return {
      w: Math.max(220, Math.ceil((Math.max(count('top'), count('bottom')) + 1) * 24 / 20) * 20),
      h: Math.max(160, Math.ceil((Math.max(count('left'), count('right')) + 1) * 24 / 20) * 20)
    };
  }
  return { w: NODE_W, h: NODE_H };
}

export function portPosition(project: Pick<Project, 'custom'>, node: DiagramNode, portId: string): Point & { side: string } {
  const ports = portsOf(project, node);
  const port = ports.find(p => p.id === portId) || ports[0];
  if (!port) return { x: node.x, y: node.y, side: 'top' };
  const side = port.side || 'top';
  const siblings = ports.filter(p => (p.side || 'top') === side);
  const index = siblings.indexOf(port) + 1;
  const { w, h } = nodeSize(node, project);
  const fraction = index / (siblings.length + 1);
  return {
    x: node.x + (side === 'left' ? 0 : side === 'right' ? w : w * fraction),
    y: node.y + (side === 'top' ? 0 : side === 'bottom' ? h : h * fraction),
    side
  };
}

export function suggestedWireKind(port: CatalogPort | null | undefined): WireKind {
  if (!port || port.kind === 'any') return 'ac';
  if (port.kind === 'dc') {
    return /minus|negative|négatif|moins|−/i.test(`${port.id} ${port.label}`) ? 'dcminus' : 'dcplus';
  }
  return isWireKind(port.kind) ? port.kind : 'ac';
}

/** Resolve the wire type, validating compatibility between both ports. */
export function resolveWireKind(
  from: CatalogPort | null | undefined,
  to: CatalogPort | null | undefined,
  wireChoice = 'auto'
): WireKind {
  if (!from) throw new Error(t('Unknown terminal.'));
  const network = NETWORK_WIRE_KINDS.includes(from.kind as WireKind)
    ? (from.kind as WireKind)
    : NETWORK_WIRE_KINDS.includes(to?.kind as WireKind)
      ? (to!.kind as WireKind)
      : null;
  let kind: WireKind = wireChoice === 'auto' ? suggestedWireKind(from.kind === 'any' && to ? to : from) : (wireChoice as WireKind);
  if (wireChoice === 'auto' && network) kind = network;
  if (wireChoice === 'auto' && !network && (from.kind === 'audio' || to?.kind === 'audio')) kind = 'audio';
  if (!isWireKind(kind)) throw new Error(t('Unknown connection type.'));
  if (to) {
    if (
      network &&
      ([from, to].some(p => ![network, 'any', 'signal'].includes(p.kind)) || kind !== network)
    ) {
      throw new Error(t('These ports do not use the same network connection type.'));
    }
    validateNetworkLink(from, to, kind);
  }
  return kind;
}

export function edgeGeometry(project: Pick<Project, 'custom' | 'nodes' | 'edges'>, edge: Edge): WireGeometry {
  const from = project.nodes.find(n => n.id === edge.from.node);
  const to = project.nodes.find(n => n.id === edge.to.node);
  if (!from || !to) return { points: [], path: '', mid: { x: 0, y: 0 }, horizontal: false, tracks: [], segments: [], manual: false };
  return routeGeometry(portPosition(project, from, edge.from.port), portPosition(project, to, edge.to.port), edge);
}

export function edgeColor(edge: Pick<Edge, 'kind'>): string {
  return KINDS[edge.kind]?.color ?? '#64748b';
}

export function nodeBounds(node: DiagramNode, project: Pick<Project, 'custom'>): Rect {
  const { w, h } = nodeSize(node, project);
  return { x: node.x, y: node.y, w, h };
}

export function diagramBounds(project: Pick<Project, 'custom' | 'nodes' | 'zones' | 'edges'>): Rect {
  const boxes: Rect[] = project.nodes
    .map(n => nodeBounds(n, project))
    .concat(project.zones.map(z => ({ x: z.x, y: z.y, w: z.width, h: z.height })));
  if (!boxes.length) return { x: 0, y: 0, w: 900, h: 600 };
  let minX = Math.min(...boxes.map(b => b.x));
  let minY = Math.min(...boxes.map(b => b.y));
  let maxX = Math.max(...boxes.map(b => b.x + b.w));
  let maxY = Math.max(...boxes.map(b => b.y + b.h));
  for (const edge of project.edges) {
    let geometry: WireGeometry;
    try {
      geometry = edgeGeometry(project, edge);
    } catch {
      continue;
    }
    for (const p of geometry.points) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
  }
  return { x: minX - 55, y: minY - 55, w: maxX - minX + 110, h: maxY - minY + 110 };
}

export function pointInRect(point: Point, rect: Rect, margin = 0): boolean {
  return point.x >= rect.x - margin && point.x <= rect.x + rect.w + margin && point.y >= rect.y - margin && point.y <= rect.y + rect.h + margin;
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function portKindMatches(port: CatalogPort): PortKind {
  return port.kind;
}
