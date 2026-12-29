import type { Edge, Project, Routing, RoutingTrack } from '../types';
import { clamp } from '../utils';
import { MAX_COORD, normalizeRouting, shiftedRouting } from './routing';

export interface NodeOrigin {
  id: string;
  x: number;
  y: number;
}

export interface SelectedRoute {
  id: string;
  routing: Routing;
}

export function selectedRoutes(project: Pick<Project, 'edges'>, ids: Iterable<string>): SelectedRoute[] {
  const set = new Set(ids);
  const routes: SelectedRoute[] = [];
  for (const edge of project.edges) {
    if (!edge.routing || !set.has(edge.from.node) || !set.has(edge.to.node)) continue;
    const routing = normalizeRouting(edge.routing);
    if (routing) routes.push({ id: edge.id, routing });
  }
  return routes;
}

function shiftTracks(routes: SelectedRoute[], dx: number, dy: number): SelectedRoute[] {
  return routes.map(route => ({ id: route.id, routing: shiftedRouting(route.routing, dx, dy)! }));
}

/**
 * Move a group while keeping relative positions and internal wire geometry intact.
 * Mutates `project` directly; callers wrap it in a history interaction or commit.
 */
export function moveSelectedNodes(
  project: Pick<Project, 'nodes' | 'edges'>,
  originals: NodeOrigin[],
  routes: SelectedRoute[],
  dx: number,
  dy: number
): void {
  for (const node of originals) {
    dx = clamp(dx, -100000 - node.x, 100000 - node.x);
    dy = clamp(dy, -100000 - node.y, 100000 - node.y);
  }
  for (const route of routes) {
    for (const track of route.routing.tracks as RoutingTrack[]) {
      if (track.axis === 'x') dx = clamp(dx, -MAX_COORD - track.value, MAX_COORD - track.value);
      else dy = clamp(dy, -MAX_COORD - track.value, MAX_COORD - track.value);
    }
  }
  const shifted = shiftTracks(routes, dx, dy);
  for (const node of originals) {
    const target = project.nodes.find(item => item.id === node.id);
    if (target) {
      target.x = node.x + dx;
      target.y = node.y + dy;
    }
  }
  for (const route of shifted) {
    const edge: Edge | undefined = project.edges.find(item => item.id === route.id);
    if (edge) edge.routing = route.routing;
  }
}
