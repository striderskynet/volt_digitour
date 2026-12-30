import type { Board, DiagramNode, Mount, Point, Project, Zone } from '../types';
import { clamp, uid } from '../utils';
import { t } from '../i18n.svelte';

export const PANEL_SLOT = 44;
export const PANEL_PAD = 28;
export const PANEL_HEADER = 68;
export const ROW_TITLE_H = 20;
export const ROW_LABEL_GAP = 8;
export const ROW_RAIL_GAP = 12;
export const DEVICE_H = 108;
export const PANEL_TERM_H = 22;
export const PANEL_PORT_DOT_OFFSET = 16;
export const PANEL_WIRE_LANE = 6;
export const PANEL_MIN_WIRE_LANES = 2;
export const PANEL_WIRE_GAP = 8;
export const ROW_BOTTOM_GAP = 22;
export const BOARD_GAP = 32;
export const RESERVE_HEADER = 44;
export const RESERVE_CARD_W = 208;
export const RESERVE_CARD_H = 62;
export const RESERVE_GAP = 12;

export interface PanelRowLayout {
  index: number;
  titleY: number;
  labelY: number;
  labelH: number;
  railY: number;
  deviceY: number;
  /** Top of the terminal strip drawn under the devices. */
  terminalY: number;
  /** Centre of the first horizontal wiring lane under the devices. */
  wireTop: number;
  wireLanes: number;
  wireH: number;
  bottom: number;
}

export interface PanelBoardLayout {
  board: Board;
  x: number;
  y: number;
  w: number;
  h: number;
  rows: PanelRowLayout[];
  labelH: number;
  contentX: number;
  contentW: number;
}

export interface PanelLooseBox {
  node: DiagramNode;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PanelLayout {
  w: number;
  h: number;
  boards: PanelBoardLayout[];
  loose: DiagramNode[];
  looseBoxes: PanelLooseBox[];
  reserveTop: number;
  reserveY: number;
  perRow: number;
}

export type PanelDropTarget =
  | { area: 'board'; boardId: string; row: number; col: number; valid: boolean; reason?: 'no-modules' | 'occupied' | 'missing-modules' }
  | { area: 'reserve'; valid: boolean };

export function allBoards(project: Pick<Project, 'board' | 'additionalBoards'>): Board[] {
  return [project.board, ...(project.additionalBoards ?? [])];
}

export function boardById(project: Pick<Project, 'board' | 'additionalBoards'>, id: string | null | undefined): Board | undefined {
  return allBoards(project).find(board => board.id === id);
}

export function mountedBoardId(project: Pick<Project, 'board'>, node: Pick<DiagramNode, 'mount'>): string | null {
  if (!node.mount) return null;
  return node.mount.boardId || project.board.id;
}

export function nodeBoard(project: Pick<Project, 'board' | 'additionalBoards'>, node: Pick<DiagramNode, 'mount'>): Board | undefined {
  return boardById(project, mountedBoardId(project, node));
}

export function boardMount(board: Board, mainBoardId: string, row: number, col: number): Mount {
  return board.id === mainBoardId ? { row, col } : { boardId: board.id, row, col };
}

export function canMount(
  project: Pick<Project, 'nodes' | 'board' | 'additionalBoards'>,
  candidate: { id?: string; modules: number },
  row: number,
  col: number,
  ignoreId = candidate.id,
  boardId = project.board.id
): boolean {
  const board = boardById(project, boardId);
  const modules = candidate.modules;
  if (!board || !modules || !Number.isInteger(row) || !Number.isInteger(col * 2) || row < 0 || row >= board.rows || col < 0 || col + modules > board.columns) return false;
  return !project.nodes.some(other => {
    if ((ignoreId && other.id === ignoreId) || !other.mount) return false;
    if (mountedBoardId(project, other) !== board.id || other.mount.row !== row) return false;
    return col < other.mount.col + other.modules && col + modules > other.mount.col;
  });
}

export function firstMount(
  project: Pick<Project, 'nodes' | 'board' | 'additionalBoards'>,
  candidate: { id?: string; modules: number },
  boardId = project.board.id
): Mount | null {
  const board = boardById(project, boardId);
  if (!board) return null;
  for (let row = 0; row < board.rows; row++) {
    for (let col = 0; col <= board.columns - candidate.modules; col += 0.5) {
      if (canMount(project, candidate, row, col, candidate.id, board.id)) return boardMount(board, project.board.id, row, col);
    }
  }
  return null;
}

export function panelDeviceWidth(node: Pick<DiagramNode, 'modules'>): number {
  return Math.max(6, node.modules * PANEL_SLOT - 3);
}

/** Number of connections drawn in the panel row gutter, per board and row. */
function panelWireCounts(project: Pick<Project, 'nodes' | 'board' | 'additionalBoards' | 'edges'>): Map<string, number[]> {
  const counts = new Map<string, number[]>();
  const byId = new Map(project.nodes.map(node => [node.id, node]));
  for (const edge of project.edges ?? []) {
    const from = byId.get(edge.from.node);
    const to = byId.get(edge.to.node);
    if (!from || !to || !from.mount || !to.mount || !from.modules || !to.modules) continue;
    if (from.mount.row !== to.mount.row) continue;
    const boardId = mountedBoardId(project, from);
    if (!boardId || mountedBoardId(project, to) !== boardId) continue;
    const board = boardById(project, boardId);
    if (!board) continue;
    const list = counts.get(boardId) ?? Array.from({ length: board.rows }, () => 0);
    list[from.mount.row] += 1;
    counts.set(boardId, list);
  }
  return counts;
}

function panelBoardLayoutBase(board: Board, wires: number[] = []): PanelBoardLayout {
  const labelH = clamp((board.labelHeightMm ?? 20) * 2.4, 26, 96);
  const contentW = board.columns * PANEL_SLOT;
  const rows: PanelRowLayout[] = [];
  let y = PANEL_HEADER;
  for (let index = 0; index < board.rows; index++) {
    const wireLanes = Math.max(PANEL_MIN_WIRE_LANES, wires[index] ?? 0);
    const wireH = PANEL_TERM_H + wireLanes * PANEL_WIRE_LANE + PANEL_WIRE_GAP;
    const titleY = y + ROW_TITLE_H;
    const labelY = y + ROW_TITLE_H + ROW_LABEL_GAP;
    const railY = labelY + labelH + ROW_RAIL_GAP;
    const deviceY = railY - 12;
    const terminalY = deviceY + DEVICE_H + 2;
    const wireTop = deviceY + DEVICE_H + PANEL_TERM_H + 4;
    const bottom = deviceY + DEVICE_H + wireH + ROW_BOTTOM_GAP;
    rows.push({ index, titleY, labelY, labelH, railY, deviceY, terminalY, wireTop, wireLanes, wireH, bottom });
    y += ROW_TITLE_H + ROW_LABEL_GAP + labelH + ROW_RAIL_GAP + DEVICE_H + wireH + ROW_BOTTOM_GAP - 12;
  }
  return {
    board,
    x: 0,
    y: 0,
    w: contentW + PANEL_PAD * 2,
    h: (rows.at(-1)?.bottom ?? PANEL_HEADER) + PANEL_PAD - ROW_BOTTOM_GAP + 8,
    rows,
    labelH,
    contentX: PANEL_PAD,
    contentW
  };
}

export function panelLayout(project: Pick<Project, 'nodes' | 'board' | 'additionalBoards' | 'settings' | 'edges'>): PanelLayout {
  const wireCounts = panelWireCounts(project);
  const boards = allBoards(project).map(board => panelBoardLayoutBase(board, wireCounts.get(board.id) ?? []));
  const columns = clamp(Math.floor(project.settings.panelColumns || 2), 1, 3);
  const widths = Array<number>(columns).fill(0);
  const heights = Array<number>(Math.ceil(boards.length / columns)).fill(0);
  boards.forEach((layout, index) => {
    widths[index % columns] = Math.max(widths[index % columns], layout.w);
    heights[Math.floor(index / columns)] = Math.max(heights[Math.floor(index / columns)], layout.h);
  });
  boards.forEach((layout, index) => {
    layout.x = widths.slice(0, index % columns).reduce((sum, value) => sum + value + BOARD_GAP, 0);
    layout.y = heights.slice(0, Math.floor(index / columns)).reduce((sum, value) => sum + value + BOARD_GAP, 0);
  });
  const w = widths.reduce((sum, value) => sum + value, 0) + BOARD_GAP * (columns - 1);
  const h = heights.reduce((sum, value) => sum + value, 0) + BOARD_GAP * Math.max(0, heights.length - 1);
  const loose = project.nodes.filter(node => node.modules > 0 && !node.mount);
  const perRow = Math.max(1, Math.floor((Math.max(w, 320) - 8) / (RESERVE_CARD_W + RESERVE_GAP)));
  const reserveTop = h + 10;
  const reserveY = h + RESERVE_HEADER + 6;
  const reserveRows = Math.ceil(loose.length / perRow);
  const looseBoxes: PanelLooseBox[] = loose.map((node, index) => ({
    node,
    x: (index % perRow) * (RESERVE_CARD_W + RESERVE_GAP),
    y: reserveY + Math.floor(index / perRow) * (RESERVE_CARD_H + RESERVE_GAP),
    w: RESERVE_CARD_W,
    h: RESERVE_CARD_H
  }));
  return {
    w: Math.max(w, 320),
    h: h + (loose.length ? RESERVE_HEADER + 10 + reserveRows * (RESERVE_CARD_H + RESERVE_GAP) : 0),
    boards,
    loose,
    looseBoxes,
    reserveTop,
    reserveY,
    perRow
  };
}

export function panelBounds(project: Pick<Project, 'nodes' | 'board' | 'additionalBoards' | 'settings' | 'edges'>): { x: number; y: number; w: number; h: number } {
  const layout = panelLayout(project);
  return { x: 0, y: 0, w: Math.max(layout.w, 320), h: layout.h };
}

export function panelDropTarget(
  project: Pick<Project, 'nodes' | 'board' | 'additionalBoards' | 'settings' | 'edges'>,
  point: Point,
  options: { ignoreId?: string; modules?: number; offsetX?: number } = {}
): PanelDropTarget | null {
  const layout = panelLayout(project);
  const modules = options.modules ?? 0;
  for (const g of layout.boards) {
    if (point.x < g.x - 6 || point.x > g.x + g.w + 6 || point.y < g.y - 6 || point.y > g.y + g.h + 6) continue;
    const row = g.rows.find(r => point.y >= r.labelY - 6 && point.y <= r.bottom + 4);
    if (!row || modules <= 0) {
      return { area: 'board', boardId: g.board.id, row: row?.index ?? -1, col: 0, valid: false, reason: modules <= 0 ? 'missing-modules' : undefined };
    }
    const width = modules * PANEL_SLOT;
    const left = point.x - (options.offsetX ?? width / 2);
    const rawCol = (left - g.x - g.contentX) / PANEL_SLOT;
    const col = clamp(Math.round(rawCol * 2) / 2, 0, Math.max(0, g.board.columns - modules));
    const candidate = { id: options.ignoreId, modules };
    const valid = canMount(project, candidate, row.index, col, options.ignoreId, g.board.id);
    return { area: 'board', boardId: g.board.id, row: row.index, col, valid, reason: valid ? undefined : 'occupied' };
  }
  if (point.y >= layout.reserveTop && point.x >= -8 && point.x <= layout.w + 8) {
    return { area: 'reserve', valid: true };
  }
  return null;
}

export function gridPoint(n: number): number {
  return Math.round(n / 20) * 20;
}

export function snapValue(n: number, enabled: boolean): number {
  return enabled ? gridPoint(n) : Math.round(n);
}

export function alignedZone(zone: Zone): Zone {
  const x = clamp(gridPoint(zone.x), -100000, 100000);
  const y = clamp(gridPoint(zone.y), -100000, 100000);
  return {
    ...zone,
    x,
    y,
    width: clamp(gridPoint(zone.x + zone.width) - x, 60, 20000),
    height: clamp(gridPoint(zone.y + zone.height) - y, 60, 20000)
  };
}

export function newZone(x: number, y: number, width: number, height: number, label?: string): Zone {
  return alignedZone({ id: uid('z'), label: label ?? t('New zone'), x, y, width, height, color: '#eaf1fb' });
}
