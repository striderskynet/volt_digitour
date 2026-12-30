<script lang="ts">
  import { onDestroy } from 'svelte';
  import { studio } from '../state/studio.svelte';
  import { dragState } from '../state/drag.svelte';
  import { t } from '../i18n.svelte';
  import { iconPath } from '../data';
  import { catalogName, categoryColor, definitionOf, portLabel } from '../domain/catalog';
  import { deviceFace, differentialType, panelCaption } from '../domain/devices';
  import { portsOf, resolveWireKind } from '../domain/geometry';
  import { KINDS, portColor } from '../domain/kinds';
  import { panelPortKey, panelPortViews, panelWirePreviewPath, panelWireViews, type PanelPortView } from '../domain/panelWiring';
  import {
    DEVICE_H,
    PANEL_HEADER,
    PANEL_SLOT,
    PANEL_TERM_H,
    ROW_BOTTOM_GAP,
    boardMount,
    mountedBoardId,
    panelDropTarget,
    panelLayout,
    type PanelBoardLayout,
    type PanelDropTarget,
    type PanelLooseBox,
    type PanelRowLayout
  } from '../domain/panels';
  import type { CatalogItem, CatalogPort, DiagramNode, Mount, Point } from '../types';
  import Dropdown from './Dropdown.svelte';
  import Icon from './Icon.svelte';

  /** Horizontal inset of the reserve cards inside the tray (layout.looseBoxes starts at x = 0). */
  const RESERVE_INSET = 10;
  const DRAG_THRESHOLD = 3;
  const DOUBLE_TAP_MS = 380;

  interface DropSlot {
    x: number;
    y: number;
    w: number;
    h: number;
    valid: boolean;
  }

  interface RingRect {
    id: string;
    x: number;
    y: number;
    w: number;
    h: number;
    mounted: boolean;
  }

  interface DeviceDrag {
    nodeId: string;
    pointerId: number;
    startX: number;
    startY: number;
    origin: Mount | null;
    grabX: number;
    before: string;
    started: boolean;
    target: PanelDropTarget | null;
  }

  interface PanDrag {
    pointerId: number;
    startX: number;
    startY: number;
    viewX: number;
    viewY: number;
    k: number;
    moved: boolean;
    boardId: string | null;
  }

  interface PanelPortRenderView extends PanelPortView {
    pending: boolean;
    hover: boolean;
    compatible: boolean | null;
  }

  interface TerminalGroup {
    node: DiagramNode;
    board: PanelBoardLayout;
    row: PanelRowLayout;
    ports: PanelPortRenderView[];
  }

  let stageEl: HTMLDivElement | undefined = $state();
  let svgEl: SVGSVGElement | undefined = $state();
  let deviceDrag = $state<DeviceDrag | null>(null);
  let panDrag = $state<PanDrag | null>(null);
  let spaceHeld = $state(false);
  let stageHovered = $state(false);
  let lastTap: { id: string; time: number; x: number; y: number } | null = null;
  let hoverPort = $state<{ node: string; port: string } | null>(null);
  let wireDrag = $state<{ pointerId: number; startX: number; startY: number; cursor: Point; hover: { node: string; port: string } | null; moved: boolean } | null>(null);
  let info = $state<{ nodeId: string; x: number; y: number } | null>(null);

  const layout = $derived(panelLayout(studio.project));

  /** Mounted, rail-capable devices per board, ordered by row then column. */
  const mountedByBoard = $derived.by(() => {
    const map = new Map<string, DiagramNode[]>();
    for (const node of studio.project.nodes) {
      if (!node.mount || node.modules <= 0) continue;
      if (deviceFace(node, definitionOf(studio.project, node)) === 'service_breaker') continue;
      const boardId = mountedBoardId(studio.project, node);
      if (!boardId) continue;
      const list = map.get(boardId) ?? [];
      list.push(node);
      map.set(boardId, list);
    }
    for (const list of map.values()) list.sort((a, b) => (a.mount!.row - b.mount!.row) || (a.mount!.col - b.mount!.col));
    return map;
  });

  const boardOptions = $derived(studio.allBoards.map(board => ({ value: board.id, label: board.name, icon: 'table' })));
  const layoutOptions = $derived([
    { value: 1, label: t('Stacked') },
    { value: 2, label: t('2 columns') },
    { value: 3, label: t('3 columns') }
  ]);

  // ----- Library drag preview (feedback only; LibraryPanel performs the drop) -----
  const libraryDef = $derived(
    studio.ui.mode === 'panel' && dragState.active ? (studio.catalog.find(item => item.id === dragState.catalogId) ?? null) : null
  );
  const libraryTarget = $derived.by(() => {
    if (!libraryDef || libraryDef.modules <= 0) return null;
    return panelDropTarget(studio.project, studio.clientToWorld(dragState.x, dragState.y), { modules: libraryDef.modules });
  });
  const librarySlot = $derived.by(() => {
    if (!libraryDef || !libraryTarget || libraryTarget.area !== 'board') return null;
    return slotRect(libraryTarget, libraryDef.modules);
  });
  const libraryReserve = $derived(libraryTarget?.area === 'reserve');

  // ----- Device drag preview -----
  const dragNode = $derived(deviceDrag ? (studio.project.nodes.find(node => node.id === deviceDrag!.nodeId) ?? null) : null);
  const deviceGhostSlot = $derived.by(() => {
    if (!deviceDrag || !deviceDrag.started || !dragNode || !deviceDrag.target) return null;
    if (deviceDrag.target.area !== 'board') return null;
    return slotRect(deviceDrag.target, dragNode.modules);
  });
  const deviceGhostReserve = $derived(!!deviceDrag?.started && deviceDrag.target?.area === 'reserve');
  const draggedRect = $derived.by(() => {
    if (!deviceDrag || !deviceDrag.started || !dragNode) return null;
    return nodeRect(dragNode);
  });

  const selectionRects = $derived.by(() => {
    const rects: RingRect[] = [];
    for (const node of studio.selectedNodes) {
      const rect = nodeRect(node);
      if (rect) rects.push({ id: node.id, ...rect, mounted: !!node.mount });
    }
    return rects;
  });

  const captionRings = $derived.by(() => {
    const rects: RingRect[] = [];
    for (const node of studio.selectedNodes) {
      if (!node.mount) continue;
      const board = layout.boards.find(item => item.board.id === mountedBoardId(studio.project, node));
      const row = board?.rows[node.mount.row];
      if (!board || !row) continue;
      rects.push({
        id: node.id,
        x: board.x + board.contentX + node.mount.col * PANEL_SLOT,
        y: board.y + row.labelY,
        w: deviceWidth(node),
        h: row.labelH,
        mounted: true
      });
    }
    return rects;
  });

  const cursor = $derived(
    wireDrag ? 'crosshair' : deviceDrag?.started || panDrag?.moved ? 'grabbing' : studio.ui.tool === 'pan' || spaceHeld ? 'grab' : 'default'
  );

  const portViews = $derived(panelPortViews(studio.project, layout));
  const wireViews = $derived(panelWireViews(studio.project, layout));
  const portByKey = $derived(new Map(portViews.map(view => [panelPortKey(view.node.id, view.port.id), view])));
  const portRenderViews = $derived.by((): PanelPortRenderView[] => {
    const pending = studio.ui.pending;
    const pendingView = pending ? portByKey.get(panelPortKey(pending.node, pending.port)) ?? null : null;
    return portViews.map(view => {
      const isPending = !!pending && pending.node === view.node.id && pending.port === view.port.id;
      const isHover = hoverPort?.node === view.node.id && hoverPort.port === view.port.id;
      let compatible: boolean | null = null;
      if (isHover && pendingView) {
        try {
          resolveWireKind(pendingView.port, view.port, studio.ui.wireChoice);
          compatible = true;
        } catch {
          compatible = false;
        }
      }
      return { ...view, pending: isPending, hover: isHover, compatible };
    });
  });
  const terminalGroups = $derived.by((): TerminalGroup[] => {
    const groups = new Map<string, TerminalGroup>();
    for (const view of portRenderViews) {
      let group = groups.get(view.node.id);
      if (!group) {
        const board = layout.boards.find(item => item.board.id === view.boardId);
        const row = board?.rows[view.row];
        if (!board || !row) continue;
        group = { node: view.node, board, row, ports: [] };
        groups.set(view.node.id, group);
      }
      group.ports.push(view);
    }
    return [...groups.values()];
  });
  const selectedWireView = $derived(wireViews.find(view => view.edge.id === studio.ui.edgeId) ?? null);
  const pendingPortView = $derived.by(() => {
    const pending = studio.ui.pending;
    return pending ? portByKey.get(panelPortKey(pending.node, pending.port)) ?? null : null;
  });
  const wirePreview = $derived.by(() => {
    if (!wireDrag || !pendingPortView) return null;
    const target = wireDrag.hover ? portByKey.get(panelPortKey(wireDrag.hover.node, wireDrag.hover.port)) ?? null : null;
    let compatible = true;
    if (target) {
      try {
        resolveWireKind(pendingPortView.port, target.port, studio.ui.wireChoice);
      } catch {
        compatible = false;
      }
    }
    return { path: panelWirePreviewPath(pendingPortView, target ?? wireDrag.cursor), color: compatible ? pendingPortView.color : '#ef4444' };
  });
  const infoNode = $derived(info ? studio.project.nodes.find(node => node.id === info!.nodeId) ?? null : null);
  const infoDef = $derived(infoNode ? definitionOf(studio.project, infoNode) : null);
  const infoTerminals = $derived(infoNode ? portsOf(studio.project, infoNode) : []);
  const infoStyle = $derived.by(() => {
    if (!info || !stageEl) return '';
    const left = Math.min(Math.max(8, info.x + 14), Math.max(8, stageEl.clientWidth - 336));
    const top = Math.min(Math.max(8, info.y + 16), Math.max(8, stageEl.clientHeight - 230));
    return `left:${left}px;top:${top}px;`;
  });

  // ---------------------------------------------------------------------------
  // Text measuring helpers (SVG has no automatic truncation)
  // ---------------------------------------------------------------------------

  function charWidth(char: string, size: number): number {
    if (/\s/.test(char)) return size * 0.3;
    if (/[ilI.,:;'|!]/.test(char)) return size * 0.3;
    if (/[MW@%#]/.test(char)) return size * 0.86;
    if (/[A-ZÀ-Ý0-9]/.test(char)) return size * 0.63;
    return size * 0.52;
  }

  function textWidth(value: string, size: number): number {
    let width = 0;
    for (const char of value) width += charWidth(char, size);
    return width;
  }

  /** Truncate with an ellipsis so the estimated width never exceeds maxWidth. */
  function fitText(value: unknown, maxWidth: number, size: number): string {
    const source = String(value ?? '').replace(/\s+/g, ' ').trim();
    if (!source || maxWidth <= 0) return '';
    if (textWidth(source, size) <= maxWidth) return source;
    const limit = maxWidth - charWidth('…', size);
    let out = '';
    let width = 0;
    for (const char of source) {
      const next = charWidth(char, size);
      if (width + next > limit) break;
      out += char;
      width += next;
    }
    return out ? `${out.trimEnd()}…` : '';
  }

  function ellipsize(value: string, maxWidth: number, size: number): string {
    const limit = maxWidth - charWidth('…', size);
    let out = '';
    let width = 0;
    for (const char of value) {
      const next = charWidth(char, size);
      if (width + next > limit) break;
      out += char;
      width += next;
    }
    return `${out.trimEnd()}…`;
  }

  /** Word-wrap into at most maxLines, ellipsizing the last line when it overflows. */
  function wrapLines(value: string, maxWidth: number, size: number, maxLines: number): string[] {
    const source = String(value ?? '').replace(/\s+/g, ' ').trim();
    if (!source || maxWidth <= 0) return [];
    const lines: string[] = [];
    let line = '';
    for (const word of source.split(' ')) {
      const candidate = line ? `${line} ${word}` : word;
      if (textWidth(candidate, size) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) {
        lines.push(line);
        line = '';
      }
      let chunk = '';
      for (const char of word) {
        if (chunk && textWidth(chunk + char, size) > maxWidth) {
          lines.push(chunk);
          chunk = '';
        }
        chunk += char;
      }
      line = chunk;
    }
    if (line || !lines.length) lines.push(line);
    if (lines.length > maxLines) {
      lines.length = maxLines;
      lines[maxLines - 1] = ellipsize(lines[maxLines - 1], maxWidth, size);
    }
    return lines;
  }

  // ---------------------------------------------------------------------------
  // Device helpers
  // ---------------------------------------------------------------------------

  function amps(value: unknown): string {
    const text = String(value ?? '').trim();
    if (!text) return '';
    return /a$/i.test(text) ? text : `${text} A`;
  }

  function joined(parts: (string | undefined | null)[], separator = ' · '): string {
    return parts.map(part => (part ?? '').trim()).filter(Boolean).join(separator);
  }

  function deviceWidth(node: Pick<DiagramNode, 'modules'>): number {
    return Math.max(6, node.modules * PANEL_SLOT - 3);
  }

  function mountedX(board: PanelBoardLayout, node: DiagramNode): number {
    return board.x + board.contentX + (node.mount?.col ?? 0) * PANEL_SLOT;
  }

  function mountedY(board: PanelBoardLayout, node: DiagramNode): number {
    return board.y + (board.rows[node.mount?.row ?? 0]?.deviceY ?? 0);
  }

  function captionOffsetY(board: PanelBoardLayout, node: DiagramNode): number {
    return board.rows[node.mount?.row ?? 0]?.labelY ?? 0;
  }

  function columnsOf(count: number): number[] {
    return Array.from({ length: Math.max(0, count) }, (_, index) => index);
  }

  function rowTitle(board: PanelBoardLayout, index: number): string {
    const label = board.board.rowLabels[index] || `${t('Row ')}${index + 1}`;
    return `${String(index + 1).padStart(2, '0')} / ${label}`;
  }

  function emptyHintY(board: PanelBoardLayout): number {
    const first = board.rows[0];
    const last = board.rows[board.rows.length - 1];
    if (!first || !last) return PANEL_HEADER + 40;
    return (first.deviceY + last.deviceY) / 2 + DEVICE_H / 2;
  }

  /** World-space rectangle of a device: its rail footprint or its reserve card. */
  function nodeRect(node: DiagramNode): { x: number; y: number; w: number; h: number } | null {
    if (node.mount) {
      const board = layout.boards.find(item => item.board.id === mountedBoardId(studio.project, node));
      const row = board?.rows[node.mount.row];
      if (!board || !row) return null;
      return { x: board.x + board.contentX + node.mount.col * PANEL_SLOT, y: board.y + row.deviceY, w: deviceWidth(node), h: DEVICE_H };
    }
    const box = layout.looseBoxes.find(item => item.node.id === node.id);
    return box ? { x: box.x + RESERVE_INSET, y: box.y, w: box.w, h: box.h } : null;
  }

  /** Ghost rectangle for a board drop target (row >= 0); null for reserve or missing rows. */
  function slotRect(target: PanelDropTarget | null, modules: number): DropSlot | null {
    if (!target || target.area !== 'board' || target.row < 0 || modules <= 0) return null;
    const board = layout.boards.find(item => item.board.id === target.boardId);
    const row = board?.rows[target.row];
    if (!board || !row) return null;
    return {
      x: board.x + board.contentX + target.col * PANEL_SLOT,
      y: board.y + row.deviceY,
      w: deviceWidth({ modules }),
      h: DEVICE_H,
      valid: target.valid
    };
  }

  function deviceTitle(node: DiagramNode, def: CatalogItem | null): string {
    const parts: (string | undefined)[] = [node.tag, node.label || catalogName(def) || t('Appliance')];
    const rating = amps(node.props.rating);
    if (rating) parts.push(rating);
    const diff = differentialType(node, def);
    if (diff) parts.push(`${t('RCD type')} ${diff}`);
    if (node.props.meterValue) parts.push(joined([node.props.meterValue, node.props.meterUnit]));
    parts.push(`${node.modules}${t(' module(s)')}`);
    return parts.filter(Boolean).join(' · ');
  }

  /** Keep the tiny terminal strip readable: short custom names stay, long catalog names become IN/OUT. */
  function terminalText(port: CatalogPort): string {
    const label = portLabel(port).trim();
    if (label.length <= 6 && !/\s/.test(label)) return label;
    return port.side === 'bottom' || port.side === 'right' ? 'OUT' : 'IN';
  }

  function breakerDetail(node: DiagramNode): string {
    return joined([amps(node.props.rating), node.props.curve]) || joined([node.props.poles]);
  }

  function rcdDiff(node: DiagramNode, def: CatalogItem | null): string {
    return joined([differentialType(node, def), node.props.sensitivity]) || 'RCD';
  }

  function rcdPillWidth(node: DiagramNode, def: CatalogItem | null, width: number): number {
    return Math.max(12, Math.min(Math.max(6, width - 8), textWidth(rcdDiff(node, def), 7.2) + 10));
  }

  function meterDetail(node: DiagramNode): string {
    return joined([amps(node.props.rating), node.props.voltage]);
  }

  function selectorThumb(node: DiagramNode): number {
    if (node.props.selectorPosition === 'on') return 53.5;
    if (node.props.selectorPosition === 'off') return 78;
    return 66;
  }

  function selectorFill(node: DiagramNode, key: string): string {
    return node.props.selectorPosition === key ? '#2563eb' : '#94a3b8';
  }

  function rotaryRadius(width: number): number {
    return Math.max(4, Math.min(17, (width - 20) / 2));
  }

  function rotaryAngle(node: DiagramNode): number {
    if (node.props.selectorPosition === 'on') return 0;
    if (node.props.selectorPosition === 'off') return -58;
    return -29;
  }

  function rotaryFill(node: DiagramNode, key: string): string {
    return node.props.selectorPosition === key ? '#ffffff' : '#aebcbd';
  }

  function surgeSlots(width: number): { index: number; x: number; w: number }[] {
    const count = width >= 62 ? 2 : 1;
    const gap = 3.5;
    const cw = Math.max(2, (width - 8 - gap * (count - 1)) / count);
    return Array.from({ length: count }, (_, index) => ({ index, x: 4 + index * (cw + gap), w: cw }));
  }

  function socketRadius(width: number): number {
    return Math.max(5, Math.min(23, width / 2 - 6));
  }

  function blankSeams(width: number): number[] {
    const seams: number[] = [];
    for (let x = 44; x < width - 4; x += 44) seams.push(x);
    return seams;
  }

  function leverY(position: string | undefined): number {
    if (position === 'off') return 63;
    if (position === 'auto') return 53.5;
    return 42.5;
  }

  function rcdLeverY(position: string | undefined): number {
    if (position === 'off') return 64;
    if (position === 'auto') return 56.5;
    return 50.5;
  }

  // ----- Caption layout (label strip) -----

  interface CaptionLayout {
    width: number;
    fontSize: number;
    lineHeight: number;
    lines: string[];
    icons: { id: string; x: number; y: number; size: number }[];
  }

  function captionLayout(node: DiagramNode, def: CatalogItem | null, labelH: number): CaptionLayout {
    const width = deviceWidth(node);
    const caption = panelCaption(node, def);
    const text = caption.text.trim();
    const padding = 2;
    const textZone = text ? Math.min(20.5, (labelH - padding * 2) * 0.45) : 0;
    const lineHeight = textZone / 2;
    const fontSize = text ? Math.min(node.modules > 1 ? 9.4 : 8.6, lineHeight - 0.5) : 8.6;
    const lines = text ? wrapLines(text, width - 6, fontSize, 2) : [];
    const iconTop = padding + textZone + (text ? 2 : 0);
    const iconSpace = Math.max(0, labelH - padding - iconTop);
    const count = caption.icons.length;
    const columns = Math.min(2, count);
    const rows = Math.ceil(count / 2);
    const gap = 1.5;
    const iconSize = count
      ? Math.max(0, Math.min(16, (width - 2 * padding - (columns - 1) * gap) / columns, (iconSpace - (rows - 1) * gap) / rows))
      : 0;
    const gridWidth = columns * iconSize + Math.max(0, columns - 1) * gap;
    const gridHeight = rows * iconSize + Math.max(0, rows - 1) * gap;
    const icons = caption.icons.map((icon, index) => ({
      id: icon.id,
      size: iconSize,
      x: (width - gridWidth) / 2 + (index % 2) * (iconSize + gap),
      y: iconTop + (iconSpace - gridHeight) / 2 + Math.floor(index / 2) * (iconSize + gap)
    }));
    return { width, fontSize, lineHeight, lines, icons };
  }

  function hasCaption(node: DiagramNode, def: CatalogItem | null): boolean {
    const caption = panelCaption(node, def);
    return !!caption.text.trim() || caption.icons.length > 0;
  }

  function captionHasText(node: DiagramNode, def: CatalogItem | null): boolean {
    return !!panelCaption(node, def).text.trim();
  }

  function captionLines(node: DiagramNode, def: CatalogItem | null, labelH: number): string[] {
    return captionLayout(node, def, labelH).lines;
  }

  function captionIcons(node: DiagramNode, def: CatalogItem | null, labelH: number): CaptionLayout['icons'] {
    return captionLayout(node, def, labelH).icons;
  }

  function captionFontSize(node: DiagramNode, def: CatalogItem | null, labelH: number): number {
    return captionLayout(node, def, labelH).fontSize;
  }

  function captionLineHeight(node: DiagramNode, def: CatalogItem | null, labelH: number): number {
    return captionLayout(node, def, labelH).lineHeight;
  }

  function captionBaseline(node: DiagramNode, def: CatalogItem | null, labelH: number): number {
    return 2 + captionLayout(node, def, labelH).fontSize;
  }

  // ---------------------------------------------------------------------------
  // Pointer interaction: devices, reserve, pan, zoom
  // ---------------------------------------------------------------------------

  function toWorld(clientX: number, clientY: number): Point {
    const rect = stageEl?.getBoundingClientRect();
    const view = studio.ui.view;
    return {
      x: (clientX - (rect?.left ?? 0) - view.x) / view.k,
      y: (clientY - (rect?.top ?? 0) - view.y) / view.k
    };
  }

  function releaseCapture(pointerId: number): void {
    try {
      if (svgEl?.hasPointerCapture(pointerId)) svgEl.releasePointerCapture(pointerId);
    } catch {
      // Pointer capture may already have been released by the browser.
    }
  }

  function openInspectorOnDouble(nodeId: string): void {
    studio.selectNode(nodeId);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      studio.ui.mobileLibraryOpen = false;
      studio.ui.mobileInspectorOpen = true;
    } else {
      studio.ui.inspectorOpen = true;
    }
  }

  function portTargetAt(clientX: number, clientY: number): { node: string; port: string } | null {
    const hit = document.elementFromPoint(clientX, clientY);
    const el = hit?.closest?.('[data-port]');
    if (!el) return null;
    const node = el.getAttribute('data-owner');
    const port = el.getAttribute('data-port-id');
    return node && port ? { node, port } : null;
  }

  function showDeviceInfo(nodeId: string, clientX: number, clientY: number): void {
    if (deviceDrag?.started || wireDrag) return;
    const rect = stageEl?.getBoundingClientRect();
    info = { nodeId, x: clientX - (rect?.left ?? 0), y: clientY - (rect?.top ?? 0) };
  }

  function showDeviceInfoAtNode(nodeId: string, target: Element): void {
    const rect = target.getBoundingClientRect();
    showDeviceInfo(nodeId, rect.left + rect.width / 2, rect.bottom);
  }

  function hideDeviceInfo(): void {
    info = null;
  }

  function startDeviceDrag(event: PointerEvent, nodeId: string): void {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (deviceDrag || panDrag || wireDrag || dragState.active) return;
    info = null;
    hoverPort = null;
    const node = studio.project.nodes.find(item => item.id === nodeId);
    if (!node) return;
    if (deviceFace(node, definitionOf(studio.project, node)) === 'service_breaker') return;
    const rect = nodeRect(node);
    if (!rect) return;
    event.stopPropagation();
    event.preventDefault();
    const world = toWorld(event.clientX, event.clientY);
    const railWidth = deviceWidth(node);
    // Reserve cards are wider than a rail footprint: map the grab point into the device width.
    const grabX = node.mount
      ? Math.min(Math.max(world.x - rect.x, 0), railWidth)
      : Math.min(Math.max(((world.x - rect.x) / rect.w) * railWidth, 0), railWidth);
    svgEl?.focus({ preventScroll: true });
    deviceDrag = {
      nodeId,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin: node.mount ? { ...node.mount } : null,
      grabX,
      before: '',
      started: false,
      target: null
    };
    try {
      svgEl?.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture can fail when the pointer is already released.
    }
  }

  function updateDeviceTarget(event: PointerEvent): void {
    if (!deviceDrag) return;
    const node = studio.project.nodes.find(item => item.id === deviceDrag!.nodeId);
    if (!node) {
      cancelActiveDrag();
      return;
    }
    deviceDrag.target = panelDropTarget(studio.project, toWorld(event.clientX, event.clientY), {
      ignoreId: node.id,
      modules: node.modules,
      offsetX: deviceDrag.grabX
    });
  }

  function onBackgroundPointerDown(event: PointerEvent): void {
    if (deviceDrag || panDrag || wireDrag || dragState.active) return;
    if (event.pointerType === 'mouse' && event.button !== 0 && event.button !== 1) return;
    const target = event.target as Element | null;
    const freePan = spaceHeld || event.button === 1 || studio.ui.tool === 'pan';
    if (!freePan) {
      const portEl = target?.closest?.('[data-port]');
      if (portEl) {
        event.preventDefault();
        const owner = portEl.getAttribute('data-owner');
        const port = portEl.getAttribute('data-port-id');
        if (!owner || !port) return;
        info = null;
        if (studio.ui.pending) {
          studio.handlePort(owner, port);
          return;
        }
        studio.handlePort(owner, port);
        const pending = studio.ui.pending as { node: string; port: string } | null;
        if (pending?.node === owner && pending.port === port) {
          svgEl?.focus({ preventScroll: true });
          try {
            svgEl?.setPointerCapture(event.pointerId);
          } catch {
            // Pointer capture can fail when the pointer is already released.
          }
          wireDrag = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            cursor: toWorld(event.clientX, event.clientY),
            hover: null,
            moved: false
          };
        }
        return;
      }
      const edgeEl = target?.closest?.('[data-panel-edge]');
      if (edgeEl) {
        event.preventDefault();
        studio.selectEdge(edgeEl.getAttribute('data-panel-edge') ?? '');
        return;
      }
    }
    if (target?.closest?.('.panel-device, .reserve-card, .panel-caption')) return;
    event.preventDefault();
    const boardId = target?.closest?.('[data-board-id]')?.getAttribute('data-board-id') ?? null;
    panDrag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      viewX: studio.ui.view.x,
      viewY: studio.ui.view.y,
      k: studio.ui.view.k,
      moved: false,
      boardId
    };
    svgEl?.focus({ preventScroll: true });
    try {
      svgEl?.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture can fail when the pointer is already released.
    }
  }

  function onPointerMove(event: PointerEvent): void {
    if (wireDrag && event.pointerId === wireDrag.pointerId) {
      const pending = studio.ui.pending;
      const target = portTargetAt(event.clientX, event.clientY);
      const hover = target && !(pending && target.node === pending.node && target.port === pending.port) ? target : null;
      wireDrag = {
        ...wireDrag,
        moved: wireDrag.moved || Math.hypot(event.clientX - wireDrag.startX, event.clientY - wireDrag.startY) > DRAG_THRESHOLD,
        cursor: toWorld(event.clientX, event.clientY),
        hover
      };
      return;
    }
    if (!deviceDrag && !panDrag && !spaceHeld && studio.ui.tool !== 'pan') {
      hoverPort = portTargetAt(event.clientX, event.clientY);
    } else if (!wireDrag) {
      hoverPort = null;
    }
    if (deviceDrag && event.pointerId === deviceDrag.pointerId) {
      if (!deviceDrag.started) {
        if (Math.hypot(event.clientX - deviceDrag.startX, event.clientY - deviceDrag.startY) <= DRAG_THRESHOLD) return;
        const node = studio.project.nodes.find(item => item.id === deviceDrag!.nodeId);
        if (!node) {
          cancelActiveDrag();
          return;
        }
        deviceDrag.before = studio.beginInteraction();
        deviceDrag.started = true;
        lastTap = null;
      }
      updateDeviceTarget(event);
      return;
    }
    if (panDrag && event.pointerId === panDrag.pointerId) {
      if (!panDrag.moved && Math.hypot(event.clientX - panDrag.startX, event.clientY - panDrag.startY) > DRAG_THRESHOLD) {
        panDrag.moved = true;
      }
      if (!panDrag.moved) return;
      studio.ui.view = {
        k: panDrag.k,
        x: panDrag.viewX + (event.clientX - panDrag.startX),
        y: panDrag.viewY + (event.clientY - panDrag.startY)
      };
    }
  }

  function onPointerUp(event: PointerEvent): void {
    if (wireDrag && event.pointerId === wireDrag.pointerId) {
      const drag = wireDrag;
      wireDrag = null;
      hoverPort = null;
      releaseCapture(event.pointerId);
      const target = portTargetAt(event.clientX, event.clientY);
      if (drag.moved && target) studio.handlePort(target.node, target.port);
      return;
    }
    if (deviceDrag && event.pointerId === deviceDrag.pointerId) {
      const drag = deviceDrag;
      releaseCapture(event.pointerId);
      if (!drag.started) {
        deviceDrag = null;
        const now = performance.now();
        const isDouble =
          !!lastTap && lastTap.id === drag.nodeId && now - lastTap.time < DOUBLE_TAP_MS && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 12;
        lastTap = isDouble ? null : { id: drag.nodeId, time: now, x: event.clientX, y: event.clientY };
        if (isDouble) openInspectorOnDouble(drag.nodeId);
        else studio.selectNode(drag.nodeId);
        return;
      }
      deviceDrag = null;
      dropDevice(drag, event);
      return;
    }
    if (panDrag && event.pointerId === panDrag.pointerId) {
      const pan = panDrag;
      panDrag = null;
      releaseCapture(event.pointerId);
      if (pan.moved) return;
      if (pan.boardId) studio.setActiveBoard(pan.boardId);
      else if (studio.ui.tool === 'select') studio.clearSelection();
    }
  }

  function onPointerCancel(event: PointerEvent): void {
    if (deviceDrag?.pointerId === event.pointerId || panDrag?.pointerId === event.pointerId || wireDrag?.pointerId === event.pointerId) cancelActiveDrag();
  }

  function dropDevice(drag: DeviceDrag, event: PointerEvent): void {
    const node = studio.project.nodes.find(item => item.id === drag.nodeId);
    if (!node) {
      studio.cancelInteraction(drag.before);
      return;
    }
    const target = panelDropTarget(studio.project, toWorld(event.clientX, event.clientY), {
      ignoreId: node.id,
      modules: node.modules,
      offsetX: drag.grabX
    });
    if (target?.area === 'board' && target.valid) {
      const board = studio.allBoards.find(item => item.id === target.boardId);
      if (!board) {
        studio.cancelInteraction(drag.before);
        return;
      }
      node.mount = boardMount(board, studio.project.board.id, target.row, target.col);
      studio.ui.activeBoardId = board.id;
      studio.finishInteraction(drag.before);
      studio.selectNode(node.id);
      return;
    }
    if (target?.area === 'reserve') {
      if (drag.origin) {
        node.mount = null;
        studio.finishInteraction(drag.before);
        studio.selectNode(node.id);
      } else {
        studio.finishInteraction(drag.before);
      }
      return;
    }
    // Invalid or outside the rail: the project was not mutated, restore defensively and cancel.
    node.mount = drag.origin;
    studio.cancelInteraction(drag.before);
    studio.toast(t('The slot is occupied or outside the rail. The device keeps its position.'), 'error');
  }

  function cancelActiveDrag(): void {
    if (wireDrag) {
      const drag = wireDrag;
      releaseCapture(drag.pointerId);
      wireDrag = null;
      hoverPort = null;
      studio.cancelWire(true);
    }
    if (deviceDrag) {
      const drag = deviceDrag;
      releaseCapture(drag.pointerId);
      deviceDrag = null;
      if (drag.started) studio.cancelInteraction(drag.before);
    }
    if (panDrag) {
      releaseCapture(panDrag.pointerId);
      panDrag = null;
    }
  }

  function deviceKeydown(event: KeyboardEvent, nodeId: string): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (event.repeat) return;
    studio.selectNode(nodeId);
  }

  function onWheel(event: WheelEvent): void {
    if (dragState.active) return;
    event.preventDefault();
    const delta = event.deltaMode === 1 ? event.deltaY * 0.045 : event.deltaMode === 2 ? event.deltaY * 0.5 : event.deltaY * 0.0015;
    studio.zoomAt(Math.exp(-delta), event.clientX, event.clientY);
  }

  // Escape only while a drag/pan is active, so we never compete with App shortcuts.
  $effect(() => {
    if (!deviceDrag && !panDrag && !wireDrag) return;
    if (typeof window === 'undefined') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      cancelActiveDrag();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Space-to-pan: only while the pointer is over this view and the canvas owns keyboard focus.
  $effect(() => {
    if (!stageHovered || typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== ' ' || event.repeat) return;
      if (document.activeElement !== svgEl) return;
      event.preventDefault();
      spaceHeld = true;
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === ' ') spaceHeld = false;
    };
    const onBlur = () => {
      spaceHeld = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  });

  onDestroy(() => {
    if (wireDrag) {
      releaseCapture(wireDrag.pointerId);
      wireDrag = null;
      studio.cancelWire(true);
    }
    if (deviceDrag) {
      releaseCapture(deviceDrag.pointerId);
      if (deviceDrag.started) studio.cancelInteraction(deviceDrag.before);
      deviceDrag = null;
    }
    panDrag = null;
  });
</script>

<div
  bind:this={stageEl}
  id="panel-stage"
  class="absolute inset-0 select-none overflow-hidden"
  style="background-color: #eef1f5; background-image: radial-gradient(rgb(148 163 184 / 0.22) 1px, transparent 1px), linear-gradient(180deg, #f5f7fa 0%, #e9edf2 100%); background-size: 22px 22px, 100% 100%;"
>
  <svg
    bind:this={svgEl}
    id="panel-svg"
    class="absolute inset-0 h-full w-full touch-none outline-none select-none"
    style="cursor: {cursor};"
    width="100%"
    height="100%"
    role="group"
    aria-label={t('Electrical panel')}
    tabindex="-1"
    onpointerdown={onBackgroundPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    onpointercancel={onPointerCancel}
    onpointerenter={() => (stageHovered = true)}
    onpointerleave={() => {
      stageHovered = false;
      spaceHeld = false;
      hoverPort = null;
      info = null;
    }}
    onwheel={onWheel}
  >
    <g id="panel-viewport" transform="translate({studio.ui.view.x} {studio.ui.view.y}) scale({studio.ui.view.k})">
      <defs>
        <linearGradient id="panel-rail-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#b9c4cf" />
          <stop offset="0.1" stop-color="#eef2f5" />
          <stop offset="0.2" stop-color="#d2d9e1" />
          <stop offset="0.3" stop-color="#9daab8" />
          <stop offset="0.38" stop-color="#e9edf1" />
          <stop offset="0.62" stop-color="#e9edf1" />
          <stop offset="0.7" stop-color="#9daab8" />
          <stop offset="0.8" stop-color="#d2d9e1" />
          <stop offset="0.9" stop-color="#eef2f5" />
          <stop offset="1" stop-color="#b3bfcb" />
        </linearGradient>
        <linearGradient id="panel-body-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#ffffff" />
          <stop offset="0.55" stop-color="#fbfcfd" />
          <stop offset="1" stop-color="#eef2f6" />
        </linearGradient>
      </defs>

      {#each layout.boards as board (board.board.id)}
        {@render boardView(board)}
      {/each}

      {#if layout.looseBoxes.length}
        {@render reserveView()}
      {/if}

      <!-- Wiring between devices mounted on the same board row. -->
      {#each wireViews as view (view.edge.id)}
        <g class="panel-wire" data-panel-edge={view.edge.id}>
          <title>{view.from.node.tag || view.from.node.label}: {view.from.label} → {view.to.node.tag || view.to.node.label}: {view.to.label} · {t(KINDS[view.edge.kind].name)}</title>
          <path
            d={view.path}
            fill="none"
            stroke="transparent"
            stroke-width="6"
            stroke-linecap="round"
            stroke-linejoin="round"
            style="cursor: pointer;"
          />
          <path
            d={view.path}
            fill="none"
            stroke={view.color}
            stroke-width={view.edge.kind === 'ac' ? '2.2' : '2.5'}
            stroke-linecap="round"
            stroke-linejoin="round"
            pointer-events="none"
          />
        </g>
      {/each}
      {#if selectedWireView}
        <path
          data-ui-only="true"
          d={selectedWireView.path}
          fill="none"
          stroke="#2563eb"
          stroke-opacity="0.22"
          stroke-width="8"
          stroke-linecap="round"
          stroke-linejoin="round"
          pointer-events="none"
        />
      {/if}

      {#each layout.boards as board (board.board.id)}
        {#each mountedByBoard.get(board.board.id) ?? [] as node (node.id)}
          {@render captionView(node, definitionOf(studio.project, node), board)}
          {@render deviceView(node, definitionOf(studio.project, node), board)}
        {/each}
      {/each}

      {#each terminalGroups as group (group.node.id)}
        {@render terminalView(group)}
      {/each}

      {#if wirePreview}
        <path
          data-ui-only="true"
          d={wirePreview.path}
          fill="none"
          stroke={wirePreview.color}
          stroke-width="2.2"
          stroke-linecap="round"
          stroke-linejoin="round"
          stroke-dasharray="7 5"
          pointer-events="none"
        />
        {#if wireDrag}
          <circle data-ui-only="true" cx={wireDrag.cursor.x} cy={wireDrag.cursor.y} r="4" fill={wirePreview.color} pointer-events="none" />
        {/if}
      {/if}

      <!-- Editor overlays: everything below is transient and removed from exports. -->
      {#each layout.boards as board (board.board.id)}
        {#if board.board.id === studio.ui.activeBoardId}
          <g data-ui-only="true" pointer-events="none">
            <rect x={board.x - 1.5} y={board.y - 1.5} width={board.w + 3} height={board.h + 3} rx="21.5" fill="none" stroke="#3b82f6" stroke-width="2" />
            <rect x={board.x + 18} y={board.y + 22} width="4" height="26" rx="2" fill="#2563eb" />
          </g>
        {/if}
      {/each}

      {#each captionRings as ring (ring.id)}
        <rect data-ui-only="true" pointer-events="none" x={ring.x - 1} y={ring.y - 1} width={ring.w + 2} height={ring.h + 2} rx="4" fill="none" stroke="#3b82f6" stroke-width="1.6" />
      {/each}

      {#if draggedRect}
        <rect
          data-ui-only="true"
          pointer-events="none"
          x={draggedRect.x}
          y={draggedRect.y}
          width={draggedRect.w}
          height={draggedRect.h}
          rx={dragNode?.mount ? 7 : 13}
          fill="#f1f4f8"
          fill-opacity="0.82"
          stroke="#b9c7d8"
          stroke-width="1"
          stroke-dasharray="4 4"
        />
      {/if}

      {#each selectionRects as ring (ring.id)}
        <rect
          data-ui-only="true"
          pointer-events="none"
          x={ring.x - 2}
          y={ring.y - 2}
          width={ring.w + 4}
          height={ring.h + 4}
          rx={ring.mounted ? 8 : 14}
          fill="#3b82f6"
          fill-opacity="0.05"
          stroke="#2563eb"
          stroke-width="2.2"
        />
      {/each}

      {#if deviceGhostSlot}
        <g data-ui-only="true" pointer-events="none">
          <rect
            x={deviceGhostSlot.x}
            y={deviceGhostSlot.y}
            width={deviceGhostSlot.w}
            height={deviceGhostSlot.h}
            rx="6"
            fill={deviceGhostSlot.valid ? '#3b82f6' : '#ef4444'}
            fill-opacity={deviceGhostSlot.valid ? 0.16 : 0.1}
            stroke={deviceGhostSlot.valid ? '#2563eb' : '#dc2626'}
            stroke-width="2"
            stroke-dasharray={deviceGhostSlot.valid ? '6 4' : '4 4'}
          />
          {#if deviceGhostSlot.valid}
            <path
              d="M{deviceGhostSlot.x + deviceGhostSlot.w / 2 - 6} {deviceGhostSlot.y + deviceGhostSlot.h / 2} h12 M{deviceGhostSlot.x + deviceGhostSlot.w / 2} {deviceGhostSlot.y + deviceGhostSlot.h / 2 - 6} v12"
              stroke="#2563eb"
              stroke-width="1.8"
              stroke-linecap="round"
              opacity="0.7"
            />
          {/if}
        </g>
      {/if}

      {#if deviceGhostReserve || libraryReserve}
        <rect
          data-ui-only="true"
          pointer-events="none"
          x="-2"
          y={layout.reserveTop - 6}
          width={layout.w + 4}
          height={layout.h - layout.reserveTop + 4}
          rx="18"
          fill="#3b82f6"
          fill-opacity="0.05"
          stroke="#3b82f6"
          stroke-width="2"
          stroke-dasharray="7 6"
        />
      {/if}

      {#if librarySlot}
        <g data-ui-only="true" pointer-events="none">
          <rect
            x={librarySlot.x}
            y={librarySlot.y}
            width={librarySlot.w}
            height={librarySlot.h}
            rx="6"
            fill={librarySlot.valid ? '#3b82f6' : '#ef4444'}
            fill-opacity={librarySlot.valid ? 0.16 : 0.1}
            stroke={librarySlot.valid ? '#2563eb' : '#dc2626'}
            stroke-width="2"
            stroke-dasharray={librarySlot.valid ? '6 4' : '4 4'}
          />
          {#if librarySlot.valid}
            <path
              d="M{librarySlot.x + librarySlot.w / 2 - 6} {librarySlot.y + librarySlot.h / 2} h12 M{librarySlot.x + librarySlot.w / 2} {librarySlot.y + librarySlot.h / 2 - 6} v12"
              stroke="#2563eb"
              stroke-width="1.8"
              stroke-linecap="round"
              opacity="0.7"
            />
          {/if}
        </g>
      {/if}
    </g>
  </svg>

  {#if infoNode && infoDef}
    <div
      class="pointer-events-none absolute z-30 w-80 max-w-[calc(100%-1rem)] rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-pop backdrop-blur-sm"
      style={infoStyle}
      role="tooltip"
    >
      <div class="flex items-center gap-2">
        <span
          class="truncate rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide"
          style="background: {categoryColor(infoDef)}1a; color: {categoryColor(infoDef)};"
        >{infoNode.tag || '—'}</span>
        {#if infoNode.props.circuit}
          <span class="truncate text-[10px] font-semibold text-slate-500">{t('Circuit')} {infoNode.props.circuit}</span>
        {/if}
      </div>
      <div class="mt-1 break-words text-sm font-semibold leading-snug text-slate-900">
        {infoNode.label || catalogName(infoDef)}
      </div>
      <div class="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
        {#if infoNode.props.rating}<span>{t('Rating')}: {infoNode.props.rating}</span>{/if}
        {#if infoNode.props.voltage}<span>{t('Voltage')}: {infoNode.props.voltage}</span>{/if}
        {#if infoNode.props.curve}<span>{t('Curve')}: {infoNode.props.curve}</span>{/if}
        {#if infoNode.props.sensitivity}<span>{t('Sensitivity')}: {infoNode.props.sensitivity}</span>{/if}
        {#if infoNode.props.location}<span>{t('Location')}: {infoNode.props.location}</span>{/if}
        <span>{infoNode.modules} {t('module(s)')}</span>
      </div>
      {#if infoTerminals.length}
        <div class="mt-2 flex flex-wrap gap-1">
          {#each infoTerminals as port (port.id)}
            <span
              class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
              style="border-left: 2px solid {portColor(port)};"
            >{portLabel(port)}</span>
          {/each}
        </div>
      {/if}
      {#if infoNode.props.notes}
        <p class="mt-2 line-clamp-3 text-[11px] leading-snug text-slate-500">{infoNode.props.notes}</p>
      {/if}
    </div>
  {/if}

  <div
    class="absolute left-1/2 top-3 z-10 flex w-max max-w-[calc(100%-0.75rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-slate-200/80 bg-white/95 px-2 py-1.5 shadow-pop backdrop-blur-sm sm:gap-2"
    role="toolbar"
    aria-label={t('Panel tools')}
  >
    <Dropdown
      value={studio.ui.activeBoardId}
      options={boardOptions}
      onchange={value => studio.setActiveBoard(String(value))}
      ariaLabel={t('Active panel')}
      size="sm"
      class="w-[min(176px,40vw)] min-w-[108px]"
    />
    <button
      type="button"
      class="btn btn-secondary btn-sm px-2.5"
      title={t('Add a panel')}
      aria-label={t('Add a panel')}
      onclick={() => studio.addBoard()}
    >
      <Icon name="plus" size={15} />
      <span class="hidden md:inline">{t('Add a panel')}</span>
    </button>
    <span class="hidden h-5 w-px bg-slate-200 sm:block" aria-hidden="true"></span>
    <Dropdown
      value={studio.project.settings.panelColumns}
      options={layoutOptions}
      onchange={value => studio.updateSettingsField('panelColumns', Number(value))}
      ariaLabel={t('Arrangement')}
      size="sm"
      class="w-[122px]"
    />
    <button
      type="button"
      class="btn btn-ghost btn-sm px-2.5"
      title={t('Fit to view')}
      aria-label={t('Fit to view')}
      onclick={() => studio.fitActiveView()}
    >
      <Icon name="fit" size={15} />
      <span class="hidden lg:inline">{t('Fit to view')}</span>
    </button>
    <span class="hidden px-0.5 text-[11px] font-semibold tabular-nums text-slate-400 sm:inline">{Math.round(studio.ui.view.k * 100)}%</span>
  </div>
</div>

<!-- ========================================================================== -->
<!-- SVG snippets                                                               -->
<!-- ========================================================================== -->

{#snippet icon(id: string, x: number, y: number, size: number, color: string, stroke: number)}
  <svg
    x={x}
    y={y}
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    stroke-width={stroke}
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    overflow="visible"
  >
    {@html iconPath(id)}
  </svg>
{/snippet}

{#snippet lever(cx: number, y: number, lw: number, lh: number, tone: string, dashed: boolean)}
  <rect
    x={cx - lw / 2}
    y={y}
    width={lw}
    height={lh}
    rx="2.5"
    fill={tone}
    stroke="#1f2c3d"
    stroke-width="0.7"
    stroke-dasharray={dashed ? '2 1.6' : undefined}
  />
  <path
    d="M{cx - lw / 2 + 2.4} {y + 4.2} H{cx + lw / 2 - 2.4} M{cx - lw / 2 + 2.4} {y + 7} H{cx + lw / 2 - 2.4}"
    stroke="#a9b6c5"
    stroke-width="1"
    stroke-linecap="round"
  />
{/snippet}

{#snippet bolt(x: number, y: number)}
  <circle cx={x} cy={y} r="2.6" fill="#e3e9ef" stroke="#8794a3" stroke-width="0.7" />
  <path d="M{x - 1.6} {y} H{x + 1.6}" stroke="#7d8a99" stroke-width="0.7" />
{/snippet}

{#snippet boardView(board: PanelBoardLayout)}
  <g data-board-id={board.board.id} class="panel-board" transform="translate({board.x} {board.y})">
    <rect x="3" y="6" width={board.w - 6} height={board.h - 6} rx="20" fill="#163454" opacity="0.05" />
    <rect x="0" y="0" width={board.w} height={board.h} rx="20" fill="#ffffff" stroke="#d8e0e8" stroke-width="1.2" />
    <rect x="18" y="22" width="4" height="26" rx="2" fill="#cbd5e1" />
    <text x="30" y="40" font-size="17" font-weight="650" fill="#263342">{fitText(board.board.name, board.w - 60, 17)}</text>
    <text x="30" y="61" font-size="11" font-weight="500" fill="#7a8795">
      {fitText(t('{rows} rows · {columns} modules per row', { rows: board.board.rows, columns: board.board.columns }), board.w - 60, 11)}
    </text>
    <path d="M28 67 H{board.w - 28}" stroke="#edf1f5" stroke-width="1" />
    {#each board.rows as row (row.index)}
      {@render rowView(board, row)}
    {/each}
    {#if !(mountedByBoard.get(board.board.id)?.length)}
      {@render emptyHint(board)}
    {/if}
  </g>
{/snippet}

{#snippet rowView(board: PanelBoardLayout, row: PanelRowLayout)}
  <g>
    <text x="24" y={row.titleY} font-size="11" font-weight="600" fill="#64748b">{fitText(rowTitle(board, row.index), board.w - 48, 11)}</text>

    <!-- Label strip -->
    <rect x={board.contentX - 4} y={row.labelY - 3} width={board.contentW + 8} height={row.labelH + 6} rx="6" fill="#eef2f6" />
    {#each columnsOf(board.board.columns) as column (column)}
      <rect
        x={board.contentX + column * PANEL_SLOT}
        y={row.labelY}
        width={PANEL_SLOT - 3}
        height={row.labelH}
        rx="3"
        fill="#fbfcfd"
        stroke="#e4eaf0"
        stroke-width="0.8"
        stroke-dasharray="2 4"
      />
    {/each}

    <!-- Mounting well, terminal strip and wiring gutter -->
    <rect x={board.contentX - 4} y={row.deviceY - 6} width={board.contentW + 8} height={DEVICE_H + row.wireH + 24} rx="9" fill="#f5f7fa" stroke="#e5eaf0" stroke-width="1" />
    {@render rail(board, row)}

    <!-- Empty slot guides and module numbers -->
    {#each columnsOf(board.board.columns) as column (column)}
      <rect
        x={board.contentX + column * PANEL_SLOT + 1.5}
        y={row.deviceY}
        width={PANEL_SLOT - 3}
        height={DEVICE_H}
        rx="4"
        fill="none"
        stroke="#dfe5ec"
        stroke-width="1"
        stroke-dasharray="3 5"
      />
      <text x={board.contentX + column * PANEL_SLOT + (PANEL_SLOT - 3) / 2} y={row.bottom - ROW_BOTTOM_GAP + 13} text-anchor="middle" font-size="8" font-weight="500" fill="#9aa7b6">
        {column + 1}
      </text>
    {/each}
  </g>
{/snippet}

{#snippet rail(board: PanelBoardLayout, row: PanelRowLayout)}
  {#if board.contentW > 24}
    <g>
      <rect
        x={board.contentX + 2}
        y={row.deviceY + 46}
        width={board.contentW - 4}
        height="26"
        rx="2"
        fill="url(#panel-rail-grad)"
        stroke="#9aa7b5"
        stroke-width="0.8"
      />
      <path d="M{board.contentX + 5} {row.deviceY + 47.5} H{board.contentX + board.contentW - 5}" stroke="#ffffff" stroke-width="1" opacity="0.65" />
      <path d="M{board.contentX + 5} {row.deviceY + 70.5} H{board.contentX + board.contentW - 5}" stroke="#6f7d8d" stroke-width="0.8" opacity="0.35" />
      {#each columnsOf(board.board.columns) as column (column)}
        <rect x={board.contentX + column * PANEL_SLOT + 14} y={row.deviceY + 55.5} width="16" height="7" rx="3.5" fill="#7f8d9d" opacity="0.5" />
      {/each}
      {@render bolt(board.contentX + 7, row.deviceY + 59)}
      {@render bolt(board.contentX + board.contentW - 7, row.deviceY + 59)}
    </g>
  {/if}
{/snippet}

{#snippet emptyHint(board: PanelBoardLayout)}
  <g data-ui-only="true" pointer-events="none">
    <rect
      x={board.w / 2 - Math.min(board.w - 56, 286) / 2}
      y={emptyHintY(board) - 18}
      width={Math.min(board.w - 56, 286)}
      height="36"
      rx="10"
      fill="#ffffff"
      fill-opacity="0.86"
      stroke="#b9c7d8"
      stroke-width="1"
      stroke-dasharray="5 4"
    />
    <text x={board.w / 2} y={emptyHintY(board) + 4.5} text-anchor="middle" font-size="12" font-weight="550" fill="#7b8a9c">
      {fitText(t('Drag modular devices here'), Math.min(board.w - 56, 286) - 20, 12)}
    </text>
  </g>
{/snippet}

{#snippet captionView(node: DiagramNode, def: CatalogItem | null, board: PanelBoardLayout)}
  {#if hasCaption(node, def)}
    <g
      class="panel-caption"
      transform="translate({mountedX(board, node)} {board.y + captionOffsetY(board, node)})"
      role="button"
      tabindex="0"
      aria-label={deviceTitle(node, def)}
      onpointerenter={event => showDeviceInfo(node.id, event.clientX, event.clientY)}
      onpointerleave={hideDeviceInfo}
      onpointerdown={event => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        event.stopPropagation();
        studio.selectNode(node.id);
      }}
      onkeydown={event => deviceKeydown(event, node.id)}
    >
      <rect width={deviceWidth(node)} height={board.labelH} rx="3" fill="#ffffff" stroke="#cbd5df" stroke-width="1" />
      {#if captionHasText(node, def)}
        <text
          x={deviceWidth(node) / 2}
          y={captionBaseline(node, def, board.labelH)}
          text-anchor="middle"
          font-size={captionFontSize(node, def, board.labelH)}
          font-weight="600"
          fill="#293b50"
        >
          {#each captionLines(node, def, board.labelH) as line, index (index)}
            <tspan x={deviceWidth(node) / 2} dy={index ? captionLineHeight(node, def, board.labelH) : 0}>{line}</tspan>
          {/each}
        </text>
      {/if}
      {#each captionIcons(node, def, board.labelH) as captionIcon (captionIcon.id + ':' + captionIcon.x)}
        {#if captionIcon.size > 1}
          {@render icon(captionIcon.id, captionIcon.x, captionIcon.y, captionIcon.size, '#3c536b', 1.8)}
        {/if}
      {/each}
    </g>
  {/if}
{/snippet}

{#snippet deviceView(node: DiagramNode, def: CatalogItem | null, board: PanelBoardLayout)}
  {#if deviceFace(node, def) !== 'service_breaker'}
    <g
      class={['panel-device', deviceDrag?.started === true && deviceDrag.nodeId === node.id ? 'dragging' : '']}
      data-node={node.id}
      data-device-face={deviceFace(node, def)}
      transform="translate({mountedX(board, node)} {mountedY(board, node)})"
      role="button"
      tabindex="0"
      aria-label={deviceTitle(node, def)}
      onpointerdown={event => startDeviceDrag(event, node.id)}
      onpointerenter={event => showDeviceInfo(node.id, event.clientX, event.clientY)}
      onpointerleave={hideDeviceInfo}
      onfocus={event => showDeviceInfoAtNode(node.id, event.currentTarget)}
      onblur={hideDeviceInfo}
      onkeydown={event => deviceKeydown(event, node.id)}
    >
      <clipPath id="panel-clip-{node.id}">
        <rect x="1.5" y="1.5" width={Math.max(2, deviceWidth(node) - 3)} height={DEVICE_H - 3} rx="5.5" />
      </clipPath>
      <rect x="0" y="2.5" width={deviceWidth(node)} height={DEVICE_H} rx="6" fill="#0f172a" opacity="0.10" />
      <rect
        class="device-body"
        x="0"
        y="0"
        width={deviceWidth(node)}
        height={DEVICE_H}
        rx="6"
        fill={deviceFace(node, def) === 'blank' ? '#e9edf2' : 'url(#panel-body-grad)'}
        stroke="#b9c4d0"
        stroke-width="1"
      />
      <g clip-path="url(#panel-clip-{node.id})">
        <!-- Tag header + category accent -->
        <rect x="1.5" y="1.5" width={Math.max(2, deviceWidth(node) - 3)} height="21" fill={categoryColor(def)} fill-opacity="0.09" />
        {#if deviceWidth(node) >= 34}
          <text x={deviceWidth(node) / 2} y="15.5" text-anchor="middle" font-size="10" font-weight="700" fill="#2f4258">
            {fitText(node.tag, deviceWidth(node) - 8, 10)}
          </text>
        {:else}
          <text x={deviceWidth(node) / 2} y="15.5" text-anchor="middle" font-size="8" font-weight="700" fill="#2f4258">
            {fitText(node.tag, Math.max(0, deviceWidth(node) - 4), 8)}
          </text>
        {/if}
        <rect x="1.5" y="21" width={Math.max(2, deviceWidth(node) - 3)} height="2.4" fill={categoryColor(def)} opacity="0.9" />

        {#if deviceFace(node, def) === 'rcd'}
          {@render faceRcd(node, def, deviceWidth(node), categoryColor(def))}
        {:else if deviceFace(node, def) === 'meter'}
          {@render faceMeter(node, deviceWidth(node))}
        {:else if deviceFace(node, def) === 'contactor'}
          {@render faceContactor(node, deviceWidth(node))}
        {:else if deviceFace(node, def) === 'rotary'}
          {@render faceRotary(node, deviceWidth(node), categoryColor(def))}
        {:else if deviceFace(node, def) === 'surge'}
          {@render faceSurge(node, deviceWidth(node))}
        {:else if deviceFace(node, def) === 'blank'}
          {@render faceBlank(node, deviceWidth(node))}
        {:else if deviceFace(node, def) === 'socket'}
          {@render faceSocket(node, deviceWidth(node))}
        {:else}
          {@render faceBreaker(node, deviceWidth(node))}
        {/if}
      </g>
    </g>
  {/if}
{/snippet}

{#snippet faceBreaker(node: DiagramNode, w: number)}
  {#if w >= 44}
    <text x={w / 2} y="33.5" text-anchor="middle" font-size="7.4" font-weight="500" fill="#64748b">{fitText(node.label, w - 8, 7.4)}</text>
  {/if}
  <rect x={w / 2 - 7} y="40" width="14" height="40" rx="3.5" fill="#e9eef3" stroke="#c9d3de" stroke-width="0.8" />
  <path d="M{w / 2} 43 V77" stroke="#c2ccd8" stroke-width="1.6" />
  {#if w >= 58}
    <text x={w / 2 - 12} y="48.5" text-anchor="end" font-size="7" font-weight="700" fill="#94a3b8">I</text>
    <text x={w / 2 - 12} y="78.5" text-anchor="end" font-size="7" font-weight="700" fill="#94a3b8">O</text>
  {/if}
  {@render lever(w / 2, leverY(node.props.selectorPosition), 11, 15, '#3b4a5e', false)}
  <text x={w / 2} y="98" text-anchor="middle" font-size={w >= 60 ? 9.2 : 8.2} font-weight="700" fill="#334155">
    {fitText(breakerDetail(node), w - 8, w >= 60 ? 9.2 : 8.2)}
  </text>
{/snippet}

{#snippet faceRcd(node: DiagramNode, def: CatalogItem | null, w: number, color: string)}
  <rect
    x={w / 2 - rcdPillWidth(node, def, w) / 2}
    y="29"
    width={rcdPillWidth(node, def, w)}
    height="13.5"
    rx="4"
    fill={color}
    fill-opacity="0.13"
    stroke={color}
    stroke-opacity="0.35"
    stroke-width="0.7"
  />
  <text x={w / 2} y="38.8" text-anchor="middle" font-size="7.2" font-weight="700" fill="#2f4a6b">
    {fitText(rcdDiff(node, def), rcdPillWidth(node, def, w) - 6, 7.2)}
  </text>
  <rect x={(w >= 58 ? w / 2 - 5 : w / 2) - 7} y="47" width="14" height="38" rx="3.5" fill="#e9eef3" stroke="#c9d3de" stroke-width="0.8" />
  <path d="M{w >= 58 ? w / 2 - 5 : w / 2} 50 V82" stroke="#c2ccd8" stroke-width="1.6" />
  {@render lever(w >= 58 ? w / 2 - 5 : w / 2, rcdLeverY(node.props.selectorPosition), 11, 15, '#3b4a5e', false)}
  {#if w >= 58}
    <rect x={w - 26} y="48.5" width="14" height="14" rx="3" fill="#e2e8f0" stroke="#a9b6c5" stroke-width="0.8" />
    <text x={w - 19} y="58.4" text-anchor="middle" font-size="8" font-weight="700" fill="#475569">T</text>
  {/if}
  <text x={w / 2} y="97.5" text-anchor="middle" font-size="8.6" font-weight="700" fill="#334155">
    {fitText(joined([amps(node.props.rating), node.props.curve]), w - 8, 8.6)}
  </text>
{/snippet}

{#snippet faceMeter(node: DiagramNode, w: number)}
  {#if w >= 44}
    <text x={w / 2} y="33" text-anchor="middle" font-size="7" font-weight="500" fill="#64748b">{fitText(node.label, w - 8, 7)}</text>
  {/if}
  <rect x="4.5" y="36" width={Math.max(2, w - 9)} height="31" rx="3" fill="#dff2fb" stroke="#9cc4d8" stroke-width="0.9" />
  <path d="M{6.5} 38.5 H{w - 6.5}" stroke="#ffffff" stroke-width="1" opacity="0.75" />
  <text x={w / 2} y="55" text-anchor="middle" font-size={w >= 64 ? 13 : 10.5} font-weight="700" fill="#155e75">
    {fitText(node.props.meterValue?.trim() || '-', w - 14, w >= 64 ? 13 : 10.5)}
  </text>
  {#if node.props.meterUnit?.trim()}
    <text x={w / 2} y="63.5" text-anchor="middle" font-size="6.6" font-weight="600" fill="#3f7d96">{fitText(node.props.meterUnit, w - 14, 6.6)}</text>
  {/if}
  <text x={w / 2} y="79.5" text-anchor="middle" font-size="7" font-weight="500" fill="#64748b">{fitText(meterDetail(node), w - 8, 7)}</text>
  <circle cx={w / 2} cy="93" r="5.6" fill="#e7ecf1" stroke="#94a3b8" stroke-width="0.8" />
  <circle cx={w / 2} cy="93" r="3.4" fill="#f8fafc" stroke="#b6c2cf" stroke-width="0.7" />
  <path d="M{w / 2 - 1.6} 92.2 l2.8 1.6 -2.8 1.6" fill="none" stroke="#64748b" stroke-width="0.9" stroke-linecap="round" stroke-linejoin="round" />
{/snippet}

{#snippet faceContactor(node: DiagramNode, w: number)}
  {#if w >= 44}
    <text x={w / 2} y="33" text-anchor="middle" font-size="7" font-weight="500" fill="#64748b">{fitText(node.label, w - 8, 7)}</text>
  {/if}
  <text x={w / 2} y="46" text-anchor="middle" font-size="10" font-weight="700" fill="#2f4258">
    {fitText(amps(node.props.rating) || node.props.poles || '-', w - 8, 10)}
  </text>
  <rect x={w / 2 - 6} y="51" width="12" height="39" rx="2.5" fill="#e8edf2" stroke="#c5cfda" stroke-width="0.8" />
  <path d="M{w / 2} 54 V87" stroke="#c2ccd8" stroke-width="1.4" />
  {#if w >= 60}
    <text x={w / 2 - 12} y="60" text-anchor="end" font-size="7.4" font-weight="700" fill={selectorFill(node, 'on')}>I</text>
    <text x={w / 2 - 12} y="73" text-anchor="end" font-size="5.6" font-weight="700" fill={selectorFill(node, 'auto')}>AUTO</text>
    <text x={w / 2 - 12} y="88" text-anchor="end" font-size="7.4" font-weight="700" fill={selectorFill(node, 'off')}>0</text>
  {/if}
  <rect
    x={w / 2 - 4.5}
    y={selectorThumb(node)}
    width="9"
    height="10"
    rx="2"
    fill={node.props.selectorPosition ? '#475569' : '#94a3b8'}
    stroke={node.props.selectorPosition ? '#2f3e50' : '#7b8a9b'}
    stroke-width="0.7"
    stroke-dasharray={node.props.selectorPosition ? undefined : '2 1.5'}
  />
  <path d="M{w / 2 - 2.2} {selectorThumb(node) + 4} h4.4" stroke="#cbd5e1" stroke-width="1" stroke-linecap="round" />
  <text x={w / 2} y="101.5" text-anchor="middle" font-size="7" font-weight="500" fill="#64748b">
    {fitText(joined([node.props.voltage, node.props.poles]), w - 8, 7)}
  </text>
{/snippet}

{#snippet faceRotary(node: DiagramNode, w: number, color: string)}
  <rect x="3.5" y="26.5" width={Math.max(2, w - 7)} height="76" rx="5" fill="#43545a" stroke="#2f3f45" stroke-width="0.9" />
  <rect x="8.5" y="29.5" width={Math.max(1, w - 17)} height="2" rx="1" fill={color} opacity="0.9" />
  {#if w >= 54}
    <text x={w / 2 - 25} y="41" text-anchor="middle" font-size="8" font-weight="700" fill={rotaryFill(node, 'off')}>0</text>
    <text x={w / 2 + 25} y="41" text-anchor="middle" font-size="8" font-weight="700" fill={rotaryFill(node, 'on')}>I</text>
  {/if}
  <circle cx={w / 2} cy="64" r={rotaryRadius(w) + 3} fill="#8b9a9d" stroke="#243a40" stroke-width="1.2" />
  <circle cx={w / 2} cy="64" r={rotaryRadius(w)} fill="#64787c" stroke="#a6b5b6" stroke-width="0.8" />
  <g transform="rotate({rotaryAngle(node)} {w / 2} 64)">
    <rect
      x={w / 2 - 3.2}
      y={64 - rotaryRadius(w) + 2}
      width="6.4"
      height={2 * rotaryRadius(w) - 4}
      rx="3.2"
      fill={node.props.selectorPosition ? '#2f454b' : '#7f9195'}
      stroke={node.props.selectorPosition ? '#1c3036' : '#566c73'}
      stroke-width="1.1"
    />
    <path d="M{w / 2 - 1} {64 - rotaryRadius(w) + 5} V{64 + rotaryRadius(w) - 8}" stroke="#b7c5c6" stroke-width="0.8" opacity="0.5" />
  </g>
  {#if !node.props.selectorPosition}
    <text x={w / 2} y="67.5" text-anchor="middle" font-size="11" font-weight="700" fill="#eef2f2">?</text>
  {/if}
  <text x={w / 2} y="98" text-anchor="middle" font-size="6.8" font-weight="600" fill="#dfe7e6">
    {fitText(joined([amps(node.props.rating), node.props.voltage]) || node.props.reference || '', w - 14, 6.8)}
  </text>
{/snippet}

{#snippet faceSurge(node: DiagramNode, w: number)}
  {#each surgeSlots(w) as slot (slot.index)}
    <g>
      <rect x={slot.x} y="27" width={slot.w} height="76" rx="3" fill="#c75251" stroke="#9c4446" stroke-width="0.8" />
      <path d="M{slot.x + 2.5} 31.5 H{slot.x + slot.w - 2.5}" stroke="#e5958f" stroke-width="1.6" opacity="0.6" stroke-linecap="round" />
      <rect x={slot.x + 3.5} y="40" width={Math.max(1, slot.w - 7)} height="38" rx="1.5" fill="#faf9f3" stroke="#d8d6cd" stroke-width="0.6" />
      <text x={slot.x + slot.w / 2} y="49.5" text-anchor="middle" font-size="5.6" font-weight="700" fill="#515c65">
        {fitText(node.props.manufacturer?.trim() || 'SPD', Math.max(0, slot.w - 10), 5.6)}
      </text>
      <text x={slot.x + slot.w / 2} y="57.5" text-anchor="middle" font-size="4.9" font-weight="500" fill="#596571">
        {fitText(node.props.reference || node.props.voltage || '', Math.max(0, slot.w - 10), 4.9)}
      </text>
      <text x={slot.x + slot.w / 2} y="65.5" text-anchor="middle" font-size="4.9" font-weight="500" fill="#596571">
        {fitText(node.props.notes || '', Math.max(0, slot.w - 10), 4.9)}
      </text>
      <rect
        x={slot.x + slot.w / 2 - Math.min(14, Math.max(4, slot.w - 4)) / 2}
        y="84"
        width={Math.min(14, Math.max(4, slot.w - 4))}
        height="5.5"
        rx="1"
        fill="#d0d4d5"
        stroke="#737c80"
        stroke-width="0.6"
      />
      <path d="M{slot.x + slot.w / 2 - 4} 86.7 H{slot.x + slot.w / 2 + 4}" stroke="#909b9f" stroke-width="0.9" />
    </g>
  {/each}
{/snippet}

{#snippet faceBlank(node: DiagramNode, w: number)}
  <rect x="2.5" y="26" width={Math.max(2, w - 5)} height="78" rx="3" fill="#dfe4ea" stroke="#c5ced8" stroke-width="0.8" />
  <path d="M4.5 28 V102" stroke="#f1f4f7" stroke-width="1" opacity="0.8" />
  {#each blankSeams(w) as seam (seam)}
    <path d="M{seam} 27 V103" stroke="#c2cbd5" stroke-width="0.8" />
  {/each}
  <path d="M{w / 2 - 6} 93 H{w / 2 + 6} M{w / 2 - 6} 96.5 H{w / 2 + 6}" stroke="#b9c3ce" stroke-width="0.9" stroke-linecap="round" />
{/snippet}

{#snippet faceSocket(node: DiagramNode, w: number)}
  {#if w >= 44}
    <text x={w / 2} y="33" text-anchor="middle" font-size="7" font-weight="500" fill="#64748b">{fitText(node.label, w - 8, 7)}</text>
  {/if}
  <circle cx={w / 2} cy="62" r={socketRadius(w) + 3} fill="#e8edf2" stroke="#b7c3ce" stroke-width="0.8" />
  <circle cx={w / 2} cy="62" r={socketRadius(w)} fill="#f7f9fb" stroke="#cfd8e1" stroke-width="0.9" />
  <circle cx={w / 2 - socketRadius(w) * 0.38} cy="64.5" r={Math.max(1.2, socketRadius(w) * 0.14)} fill="#2b3a4c" />
  <circle cx={w / 2 + socketRadius(w) * 0.38} cy="64.5" r={Math.max(1.2, socketRadius(w) * 0.14)} fill="#2b3a4c" />
  <rect
    x={w / 2 - 1.6}
    y={62 - socketRadius(w) * 0.74}
    width="3.2"
    height={Math.max(4, socketRadius(w) * 0.34)}
    rx="1.6"
    fill="#8795a5"
    stroke="#5a6b7d"
    stroke-width="0.6"
  />
  <text x={w / 2} y="100" text-anchor="middle" font-size="7.2" font-weight="650" fill="#475569">
    {fitText(joined([amps(node.props.rating), node.props.poles]), w - 8, 7.2)}
  </text>
{/snippet}

{#snippet terminalView(group: TerminalGroup)}
  <g class="panel-terminals">
    <rect
      x={mountedX(group.board, group.node)}
      y={group.board.y + group.row.terminalY}
      width={deviceWidth(group.node)}
      height={PANEL_TERM_H - 2}
      rx="3"
      fill="#fbfcfd"
      stroke="#dbe3ec"
      stroke-width="0.8"
    />
    {#each group.ports as view, index (view.port.id)}
      {#if index > 0}
        <path
          d="M{view.x - deviceWidth(group.node) / group.ports.length / 2} {group.board.y + group.row.terminalY + 3} V{group.board.y + group.row.terminalY + PANEL_TERM_H - 5}"
          stroke="#e5ebf2"
          stroke-width="0.7"
          pointer-events="none"
        />
      {/if}
      <text
        x={view.x}
        y={group.board.y + group.row.terminalY + 9.5}
        text-anchor="middle"
        font-size="6"
        font-weight="650"
        fill="#5b6b7d"
        pointer-events="none"
      >{fitText(terminalText(view.port), Math.max(8, deviceWidth(group.node) / group.ports.length - 3), 6)}</text>
      <g
        class="panel-port"
        data-port
        data-owner={group.node.id}
        data-port-id={view.port.id}
        transform="translate({view.x} {view.y})"
        style="cursor: crosshair;"
      >
        <title>{view.label}</title>
            <circle r="11" fill="transparent" />
        {#if view.pending || view.hover}
          <circle
            data-ui-only="true"
            r={view.pending ? 10 : 8.5}
            fill={view.pending ? view.color : 'transparent'}
            fill-opacity={view.pending ? 0.15 : 0}
            stroke={view.pending ? view.color : view.compatible === false ? '#ef4444' : '#2563eb'}
            stroke-width="1.5"
            stroke-dasharray={view.pending ? '3 3' : undefined}
            pointer-events="none"
          />
        {/if}
        <circle
          r={view.pending ? 6.5 : 5.2}
          fill={view.pending ? view.color : view.connected ? view.color : '#ffffff'}
          fill-opacity={view.connected && !view.pending ? 0.35 : 1}
          stroke={view.pending ? '#ffffff' : view.color}
          stroke-width="2"
          pointer-events="none"
        />
      </g>
    {/each}
  </g>
{/snippet}

{#snippet reserveView()}
  <g class="panel-reserve">
    <rect
      x="0"
      y={layout.reserveTop - 4}
      width={layout.w}
      height={layout.h - layout.reserveTop - 2}
      rx="16"
      fill="#f8fafc"
      stroke="#cbd5e1"
      stroke-width="1"
      stroke-dasharray="7 6"
    />
    <text x="20" y={layout.reserveTop + 22} font-size="12.5" font-weight="650" fill="#5b6b7d">{t('Devices to place')}</text>
    <rect x={20 + textWidth(t('Devices to place'), 12.5) + 8} y={layout.reserveTop + 11} width="22" height="16" rx="8" fill="#e2e8f0" />
    <text x={20 + textWidth(t('Devices to place'), 12.5) + 19} y={layout.reserveTop + 22.5} text-anchor="middle" font-size="9.5" font-weight="700" fill="#5b6b7d">
      {layout.looseBoxes.length}
    </text>
    {#each layout.looseBoxes as box (box.node.id)}
      {@render reserveCard(box)}
    {/each}
  </g>
{/snippet}

{#snippet reserveCard(box: PanelLooseBox)}
  {#if deviceFace(box.node, definitionOf(studio.project, box.node)) !== 'service_breaker'}
    <g
      class={['reserve-card', deviceDrag?.started === true && deviceDrag.nodeId === box.node.id ? 'dragging' : '']}
      data-node={box.node.id}
      transform="translate({box.x + RESERVE_INSET} {box.y})"
      role="button"
      tabindex="0"
      aria-label={deviceTitle(box.node, definitionOf(studio.project, box.node))}
      onpointerdown={event => startDeviceDrag(event, box.node.id)}
      onkeydown={event => deviceKeydown(event, box.node.id)}
    >
      <title>{deviceTitle(box.node, definitionOf(studio.project, box.node))}</title>
      <rect x="0" y="2" width={box.w} height={box.h} rx="12" fill="#0f172a" opacity="0.07" />
      <rect class="reserve-card-body" width={box.w} height={box.h} rx="12" fill="#ffffff" stroke="#d5dde6" stroke-width="1" />
      <rect x="1.5" y="12" width="4" height={box.h - 24} rx="2" fill={categoryColor(definitionOf(studio.project, box.node))} />
      <rect x="14" y="13" width="36" height="36" rx="10" fill={categoryColor(definitionOf(studio.project, box.node))} fill-opacity="0.12" />
      {@render icon(
        definitionOf(studio.project, box.node)?.icon ?? 'box',
        22,
        21,
        20,
        categoryColor(definitionOf(studio.project, box.node)),
        1.7
      )}
      <text x="60" y="25" font-size="10.5" font-weight="700" fill="#2f4258">{fitText(box.node.tag, box.w - 74, 10.5)}</text>
      <text x="60" y="41.5" font-size="11" font-weight="550" fill="#475569">
        {fitText(box.node.label || catalogName(definitionOf(studio.project, box.node)), box.w - 74, 11)}
      </text>
      <text x="60" y="55" font-size="9" font-weight="500" fill="#8a98a9">{box.node.modules}{t(' module(s)')}</text>
    </g>
  {/if}
{/snippet}

<style>
  .panel-device {
    cursor: grab;
    outline: none;
  }
  .panel-device.dragging {
    cursor: grabbing;
  }
  .panel-device:hover .device-body {
    stroke: #9fb0c2;
  }
  .panel-device:focus-visible .device-body {
    stroke: #2563eb;
    stroke-width: 2.2;
  }
  .reserve-card {
    cursor: grab;
    outline: none;
  }
  .reserve-card.dragging {
    cursor: grabbing;
  }
  .reserve-card:hover .reserve-card-body {
    stroke: #9fb0c2;
  }
  .reserve-card:focus-visible .reserve-card-body {
    stroke: #2563eb;
    stroke-width: 2;
  }
</style>
