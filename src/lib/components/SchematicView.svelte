<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { studio } from '../state/studio.svelte';
  import { t, getLanguage } from '../i18n.svelte';
  import { iconPath } from '../data';
  import { catalogName, categoryColor, categoryName, categoryOf, definitionOf, portLabel } from '../domain/catalog';
  import { KINDS, isWireKind } from '../domain/kinds';
  import { edgeGeometry, isNetworkDevice, nodeBounds, nodeSize, portPosition, portsOf, rectsIntersect, resolveWireKind } from '../domain/geometry';
  import { moveSelectedNodes, selectedRoutes, type NodeOrigin, type SelectedRoute } from '../domain/movement';
  import { MAX_COORD, normalizeRouting, routeGeometry, type WireGeometry } from '../domain/routing';
  import { snapValue } from '../domain/panels';
  import { clamp, uid } from '../utils';
  import type { CatalogPort, DiagramNode, Edge, Point, Rect, RoutingTrack, WireKind } from '../types';
  import Icon from './Icon.svelte';

  let stageEl: HTMLDivElement | undefined = $state();
  let svgEl: SVGSVGElement | undefined = $state();
  let spaceDown = $state(false);
  let hoverPort = $state<{ node: string; port: string } | null>(null);

  type Drag =
    | { kind: 'pan'; pointerId: number; startClient: Point; startView: Point }
    | {
        kind: 'node';
        pointerId: number;
        startClient: Point;
        startWorld: Point;
        before: string;
        originals: NodeOrigin[];
        routes: SelectedRoute[];
        moved: boolean;
      }
    | { kind: 'marquee'; pointerId: number; start: Point; current: Point; original: string[] }
    | { kind: 'zone'; pointerId: number; start: Point; current: Point }
    | { kind: 'zone-move'; pointerId: number; startWorld: Point; origin: Point; zoneId: string; before: string; moved: boolean }
    | { kind: 'zone-resize'; pointerId: number; startWorld: Point; originSize: { width: number; height: number }; zoneId: string; before: string; moved: boolean }
    | {
        kind: 'route';
        pointerId: number;
        startWorld: Point;
        edgeId: string;
        index: number;
        axis: 'x' | 'y';
        startTracks: RoutingTrack[];
        before: string;
        moved: boolean;
      }
    | { kind: 'wire-drag'; pointerId: number; startClient: Point; cursor: Point; hover: { node: string; port: string } | null; moved: boolean }
    | { kind: 'pinch'; distance: number; view: Point & { k: number }; world: Point };

  let drag = $state.raw<Drag | null>(null);
  const touchPointers = new Map<number, Point>();

  const project = $derived(studio.project);
  const selection = $derived(new Set(studio.ui.selection));
  const selectedEdgeId = $derived(studio.ui.edgeId);
  const selectedZoneId = $derived(studio.ui.zoneId);
  const settings = $derived(studio.project.settings);

  function wrapLines(text: unknown, maxChars: number, maxLines: number): string[] {
    const value = String(text ?? '').trim();
    if (!value) return [];
    const words = value.split(/\s+/);
    const lines: string[] = [];
    let current = '';
    let truncated = false;
    for (const word of words) {
      const chunk = word.length > maxChars ? word.slice(0, maxChars) : word;
      if (!current) current = chunk;
      else if ((current + ' ' + chunk).length <= maxChars) current += ' ' + chunk;
      else {
        lines.push(current);
        current = chunk;
        if (lines.length === maxLines) {
          truncated = true;
          break;
        }
      }
    }
    if (current && lines.length < maxLines) lines.push(current);
    else if (current) truncated = true;
    if (truncated && lines.length) {
      const last = lines[lines.length - 1];
      lines[lines.length - 1] = `${last.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
    }
    return lines;
  }

  function truncate(value: unknown, max: number): string {
    const text = String(value ?? '').trim();
    return text.length > max ? `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…` : text;
  }

  function portColor(port: CatalogPort): string {
    if (port.kind === 'any') return KINDS.ac.color;
    if (port.kind === 'dc') return /minus|negative|négatif|moins|−/i.test(`${port.id} ${port.label}`) ? KINDS.dcminus.color : KINDS.dcplus.color;
    return KINDS[port.kind as WireKind]?.color ?? '#64748b';
  }

  function canConnect(from: CatalogPort, to: CatalogPort): boolean {
    try {
      resolveWireKind(from, to, studio.ui.wireChoice);
      return true;
    } catch {
      return false;
    }
  }

  function currentPending(): { node: string; port: string } | null {
    return studio.ui.pending;
  }

  const nodeViews = $derived.by(() => {
    const current = studio.project;
    return current.nodes.map(node => {
      const def = definitionOf(current, node);
      const size = nodeSize(node, current);
      const color = node.type === '__note' ? '#d97706' : categoryColor(def);
      const isNote = node.type === '__note';
      const isNetwork = !isNote && isNetworkDevice(node, current);
      const quantity = typeof node.props.quantity === 'number' ? node.props.quantity : 1;
      const maxLabelChars = Math.max(10, Math.floor((size.w - (isNote ? 30 : 72)) / 6.35));
      const labelLines = wrapLines(isNote ? node.label : node.label, maxLabelChars, 2);
      const noteChars = Math.max(16, Math.floor((size.w - 30) / 5.9));
      const noteMaxLines = Math.max(1, Math.floor((size.h - 62) / 15));
      const networkLines: { label: string; value: string }[] = [];
      if (isNetwork) {
        if (node.props.hostname) networkLines.push({ label: 'HOST', value: truncate(node.props.hostname, Math.max(12, Math.floor((size.w - 92) / 5.9))) });
        if (node.props.ip) networkLines.push({ label: 'IP', value: truncate(node.props.ip, Math.max(12, Math.floor((size.w - 64) / 5.9))) });
        if (node.props.mac) networkLines.push({ label: 'MAC', value: truncate(node.props.mac, Math.max(12, Math.floor((size.w - 78) / 5.9))) });
        if (!networkLines.length && node.props.ssid) networkLines.push({ label: 'SSID', value: truncate(node.props.ssid, Math.max(12, Math.floor((size.w - 82) / 5.9))) });
      }
      const rating = truncate(
        [node.props.rating, node.props.curve && !String(node.props.rating || '').toUpperCase().includes(String(node.props.curve).toUpperCase()) ? node.props.curve : ''].filter(Boolean).join(' · '),
        14
      );
      const meta = truncate(node.props.location || (isNetwork ? node.props.hostname || categoryName(categoryOf(def)) : categoryName(categoryOf(def))), Math.max(16, Math.floor((size.w - 34) / 5.8)));
      return {
        node,
        def,
        w: size.w,
        h: size.h,
        color,
        isNote,
        isNetwork,
        selected: selection.has(node.id),
        quantity,
        icon: def?.icon || 'note',
        tag: node.tag || '-',
        labelLines,
        noteLines: isNote ? wrapLines(node.props.text, noteChars, noteMaxLines) : [],
        networkLines: networkLines.slice(0, 4),
        networkStartY: 72 + labelLines.length * 14,
        meta,
        rating
      };
    });
  });

  const edgeViews = $derived.by(() => {
    const current = studio.project;
    return current.edges
      .map(edge => {
        let geometry: WireGeometry | null = null;
        try {
          geometry = edgeGeometry(current, edge);
        } catch {
          geometry = null;
        }
        if (!geometry) return null;
        const label = edge.label.trim() || (current.settings.wireLabels ? t(KINDS[edge.kind].short) : '');
        const kindName = edge.kind === 'ac' ? KINDS.ac.short : KINDS[edge.kind].short;
        const text = edge.label.trim() || (current.settings.wireLabels ? t(kindName) : '');
        return {
          edge,
          geometry,
          color: KINDS[edge.kind]?.color ?? '#64748b',
          label: current.settings.wireLabels ? text : '',
          selected: selectedEdgeId === edge.id
        };
      })
      .filter((view): view is NonNullable<typeof view> => view !== null);
  });
  const selectedEdgeView = $derived(edgeViews.find(view => view.selected) ?? null);

  const pendingInfo = $derived.by(() => {
    const pending = studio.ui.pending;
    if (!pending) return null;
    const node = project.nodes.find(item => item.id === pending.node);
    if (!node) return null;
    const port = portsOf(project, node).find(item => item.id === pending.port);
    if (!port) return null;
    return { node, port, pos: portPosition(project, node, port.id), color: portColor(port) };
  });

  const portViews = $derived.by(() => {
    const current = studio.project;
    const hover = hoverPort;
    return current.nodes.flatMap(node =>
      portsOf(current, node).map(port => {
        const pos = portPosition(current, node, port.id);
        const pending = pendingInfo?.node.id === node.id && pendingInfo.port.id === port.id;
        const isHover = hover?.node === node.id && hover.port === port.id;
        const compatible = isHover && pendingInfo ? canConnect(pendingInfo.port, port) : null;
        return { node, port, pos, color: portColor(port), pending, hover: isHover, compatible };
      })
    );
  });

  const wirePreview = $derived.by(() => {
    const currentDrag = drag;
    if (!pendingInfo || !currentDrag || currentDrag.kind !== 'wire-drag') return null;
    let path = '';
    let end = currentDrag.cursor;
    let compatible = true;
    if (currentDrag.hover) {
      const targetNode = project.nodes.find(item => item.id === currentDrag.hover!.node);
      const targetPort = targetNode ? portsOf(project, targetNode).find(item => item.id === currentDrag.hover!.port) : null;
      if (targetNode && targetPort) {
        end = portPosition(project, targetNode, targetPort.id);
        compatible = canConnect(pendingInfo.port, targetPort);
        try {
          path = routeGeometry(pendingInfo.pos, end, {}).path;
        } catch {
          path = '';
        }
      }
    }
    if (!path) {
      const stub = 34;
      const dx = pendingInfo.pos.side === 'left' ? -stub : pendingInfo.pos.side === 'right' ? stub : 0;
      const dy = pendingInfo.pos.side === 'top' ? -stub : pendingInfo.pos.side === 'bottom' ? stub : 0;
      path = `M${pendingInfo.pos.x},${pendingInfo.pos.y} C${pendingInfo.pos.x + dx},${pendingInfo.pos.y + dy} ${end.x - dx},${end.y - dy} ${end.x},${end.y}`;
    }
    return { path, compatible, color: compatible ? pendingInfo.color : '#ef4444' };
  });

  const previewRect = $derived.by(() => {
    const currentDrag = drag;
    if (!currentDrag || (currentDrag.kind !== 'marquee' && currentDrag.kind !== 'zone')) return null;
    return {
      x: Math.min(currentDrag.start.x, currentDrag.current.x),
      y: Math.min(currentDrag.start.y, currentDrag.current.y),
      w: Math.abs(currentDrag.current.x - currentDrag.start.x),
      h: Math.abs(currentDrag.current.y - currentDrag.start.y)
    };
  });

  const gridStep = $derived(20 * studio.ui.view.k);
  const gridOffsetX = $derived(((studio.ui.view.x % gridStep) + gridStep) % gridStep);
  const gridOffsetY = $derived(((studio.ui.view.y % gridStep) + gridStep) % gridStep);

  const hint = $derived.by(() => {
    if (studio.ui.pending) return t('Click the destination port');
    switch (studio.ui.tool) {
      case 'pan':
        return t('Pan the view · Scroll to zoom');
      case 'wire':
        return t('Click the starting port');
      case 'zone':
        return t('Draw a zone to organise a room or circuit');
      case 'note':
        return t('Click the diagram to add a note');
      default:
        return t('Drag to move · Shift to select multiple items');
    }
  });

  const cursorStyle = $derived.by(() => {
    if (drag?.kind === 'node' || drag?.kind === 'zone-move' || drag?.kind === 'route' || drag?.kind === 'zone-resize') return 'grabbing';
    if (drag?.kind === 'pan') return 'grabbing';
    if (spaceDown || studio.ui.tool === 'pan') return 'grab';
    if (studio.ui.tool === 'zone' || studio.ui.tool === 'note' || studio.ui.tool === 'wire') return 'crosshair';
    return 'default';
  });

  const isEmpty = $derived(studio.project.nodes.length === 0 && studio.project.zones.length === 0);

  function isTypingTarget(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    return !!el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable);
  }

  function capture(event: PointerEvent): void {
    try {
      svgEl?.setPointerCapture(event.pointerId);
    } catch {
      // Capture is best-effort; dragging still works while the pointer stays over the SVG.
    }
  }

  function release(event: PointerEvent): void {
    try {
      if (svgEl?.hasPointerCapture(event.pointerId)) svgEl.releasePointerCapture(event.pointerId);
    } catch {
      // Already released.
    }
  }

  function portElementAt(clientX: number, clientY: number): Element | null {
    const hit = document.elementFromPoint(clientX, clientY);
    return hit ? hit.closest('[data-port]') : null;
  }

  function portTargetAt(clientX: number, clientY: number): { node: string; port: string } | null {
    const el = portElementAt(clientX, clientY);
    if (!el) return null;
    const node = el.getAttribute('data-owner');
    const port = el.getAttribute('data-port-id');
    return node && port ? { node, port } : null;
  }

  function startPan(event: PointerEvent, point: Point, clearOnClick = false): void {
    capture(event);
    drag = { kind: 'pan', pointerId: event.pointerId, startClient: { x: event.clientX, y: event.clientY }, startView: { x: studio.ui.view.x, y: studio.ui.view.y } };
    if (clearOnClick) studio.clearSelection();
  }

  function startPinch(): void {
    const points = [...touchPointers.values()];
    if (points.length < 2 || !svgEl) return;
    const [a, b] = points;
    const rect = svgEl.getBoundingClientRect();
    const midpoint = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const view = { ...studio.ui.view };
    const world = { x: (midpoint.x - rect.left - view.x) / view.k, y: (midpoint.y - rect.top - view.y) / view.k };
    if (drag) cancelDrag();
    for (const pointerId of touchPointers.keys()) {
      try {
        svgEl.setPointerCapture(pointerId);
      } catch {
        // Best effort.
      }
    }
    drag = { kind: 'pinch', distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), view, world };
  }

  function autoPan(clientX: number, clientY: number): void {
    if (!svgEl) return;
    const rect = svgEl.getBoundingClientRect();
    const margin = 36;
    let dx = 0;
    let dy = 0;
    if (clientX < rect.left + margin) dx = Math.min(20, (rect.left + margin - clientX) * 0.35 + 4);
    else if (clientX > rect.right - margin) dx = -Math.min(20, (clientX - (rect.right - margin)) * 0.35 + 4);
    if (clientY < rect.top + margin) dy = Math.min(20, (rect.top + margin - clientY) * 0.35 + 4);
    else if (clientY > rect.bottom - margin) dy = -Math.min(20, (clientY - (rect.bottom - margin)) * 0.35 + 4);
    if (dx || dy) studio.ui.view = { ...studio.ui.view, x: studio.ui.view.x + dx, y: studio.ui.view.y + dy };
  }

  function onPointerDown(event: PointerEvent): void {
    if (event.pointerType === 'touch') {
      touchPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touchPointers.size === 2) {
        event.preventDefault();
        startPinch();
        return;
      }
    }
    if (event.pointerType === 'mouse' && event.button !== 0 && event.button !== 1) return;
    svgEl?.focus({ preventScroll: true });
    const target = event.target as Element;
    const world = studio.clientToWorld(event.clientX, event.clientY);
    const tool = studio.ui.tool;

    if (event.button === 1 || spaceDown || tool === 'pan') {
      event.preventDefault();
      startPan(event, world);
      return;
    }

    const portEl = target.closest('[data-port]');
    if (portEl && tool !== 'zone' && tool !== 'note') {
      event.preventDefault();
      const owner = portEl.getAttribute('data-owner');
      const port = portEl.getAttribute('data-port-id');
      if (!owner || !port) return;
      if (studio.ui.pending) {
        studio.handlePort(owner, port);
        return;
      }
      studio.handlePort(owner, port);
      const pendingAfter = currentPending();
      if (pendingAfter?.node === owner && pendingAfter?.port === port) {
        capture(event);
        drag = { kind: 'wire-drag', pointerId: event.pointerId, startClient: { x: event.clientX, y: event.clientY }, cursor: world, hover: null, moved: false };
      }
      return;
    }

    if (tool === 'zone') {
      event.preventDefault();
      capture(event);
      drag = { kind: 'zone', pointerId: event.pointerId, start: world, current: world };
      return;
    }

    if (tool === 'note') {
      event.preventDefault();
      studio.addNoteAt(world.x, world.y);
      studio.setTool('select');
      return;
    }

    if (tool === 'wire') {
      const edgeEl = target.closest('[data-edge]');
      if (edgeEl) {
        event.preventDefault();
        studio.setTool('select');
        studio.selectEdge(edgeEl.getAttribute('data-edge') || '');
        return;
      }
      event.preventDefault();
      startPan(event, world);
      return;
    }

    const handle = target.closest('[data-route-handle]');
    if (handle) {
      const edgeId = handle.getAttribute('data-route-handle') ?? '';
      const index = Number(handle.getAttribute('data-segment-index'));
      const edge = project.edges.find(item => item.id === edgeId);
      const view = edgeViews.find(item => item.edge.id === edgeId);
      if (!edgeId || !edge || !view || !Number.isInteger(index) || !view.geometry.segments[index]) return;
      event.preventDefault();
      capture(event);
      drag = {
        kind: 'route',
        pointerId: event.pointerId,
        startWorld: world,
        edgeId,
        index,
        axis: view.geometry.segments[index].axis,
        startTracks: view.geometry.tracks.map(track => ({ ...track })),
        before: '',
        moved: false
      };
      return;
    }

    const resizeHandle = target.closest('[data-resize-zone]');
    if (resizeHandle) {
      const zoneId = resizeHandle.getAttribute('data-resize-zone') || '';
      const zone = project.zones.find(item => item.id === zoneId);
      if (!zone) return;
      event.preventDefault();
      capture(event);
      drag = {
        kind: 'zone-resize',
        pointerId: event.pointerId,
        startWorld: world,
        originSize: { width: zone.width, height: zone.height },
        zoneId,
        before: '',
        moved: false
      };
      return;
    }

    const nodeEl = target.closest('[data-node]');
    if (nodeEl) {
      const id = nodeEl.getAttribute('data-node');
      const node = project.nodes.find(item => item.id === id);
      if (!node) return;
      event.preventDefault();
      if (event.shiftKey) {
        studio.selectNode(node.id, true);
        if (!studio.ui.selection.includes(node.id)) return;
      } else if (!studio.ui.selection.includes(node.id)) {
        studio.selectNode(node.id);
      } else {
        studio.ui.edgeId = null;
        studio.ui.zoneId = null;
        studio.ui.pending = null;
      }
      const ids = new Set(studio.ui.selection);
      const originals: NodeOrigin[] = project.nodes.filter(item => ids.has(item.id)).map(item => ({ id: item.id, x: item.x, y: item.y }));
      const routes = selectedRoutes(project, ids);
      capture(event);
      drag = {
        kind: 'node',
        pointerId: event.pointerId,
        startClient: { x: event.clientX, y: event.clientY },
        startWorld: world,
        before: '',
        originals,
        routes,
        moved: false
      };
      return;
    }

    const edgeEl = target.closest('[data-edge]');
    if (edgeEl) {
      event.preventDefault();
      studio.selectEdge(edgeEl.getAttribute('data-edge') || '');
      return;
    }

    const zoneTitle = target.closest('[data-zone-title]');
    if (zoneTitle) {
      const zoneId = zoneTitle.getAttribute('data-zone-title') || '';
      const zone = project.zones.find(item => item.id === zoneId);
      if (!zone) return;
      event.preventDefault();
      studio.selectZone(zone.id);
      capture(event);
      drag = {
        kind: 'zone-move',
        pointerId: event.pointerId,
        startWorld: world,
        origin: { x: zone.x, y: zone.y },
        zoneId,
        before: '',
        moved: false
      };
      return;
    }

    if (event.shiftKey) {
      event.preventDefault();
      capture(event);
      drag = { kind: 'marquee', pointerId: event.pointerId, start: world, current: world, original: [...studio.ui.selection] };
      return;
    }

    event.preventDefault();
    startPan(event, world, true);
  }

  function beginThreshold(distance: number): boolean {
    return distance > 3;
  }

  function onPointerMove(event: PointerEvent): void {
    if (event.pointerType === 'touch' && touchPointers.has(event.pointerId)) {
      touchPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }
    const currentDrag = drag;
    if (!currentDrag) {
      if (studio.ui.tool === 'wire' && !spaceDown) hoverPort = portTargetAt(event.clientX, event.clientY);
      else if (hoverPort) hoverPort = null;
      return;
    }
    if (currentDrag.kind === 'pinch') {
      const points = [...touchPointers.values()];
      if (points.length < 2 || !svgEl) return;
      const [a, b] = points;
      const rect = svgEl.getBoundingClientRect();
      const midpoint = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const k = clamp(currentDrag.view.k * (Math.hypot(a.x - b.x, a.y - b.y) / currentDrag.distance), 0.04, 3);
      studio.ui.view = {
        k,
        x: midpoint.x - rect.left - currentDrag.world.x * k,
        y: midpoint.y - rect.top - currentDrag.world.y * k
      };
      return;
    }
    if (currentDrag.kind === 'pan') {
      studio.ui.view = {
        ...studio.ui.view,
        x: currentDrag.startView.x + (event.clientX - currentDrag.startClient.x),
        y: currentDrag.startView.y + (event.clientY - currentDrag.startClient.y)
      };
      return;
    }

    event.preventDefault();
    if (event.pointerType === 'mouse' || event.pointerType === 'pen') autoPan(event.clientX, event.clientY);
    const world = studio.clientToWorld(event.clientX, event.clientY);

    if (currentDrag.kind === 'node') {
      if (!currentDrag.moved) {
        if (!beginThreshold(Math.hypot(event.clientX - currentDrag.startClient.x, event.clientY - currentDrag.startClient.y))) return;
        drag = { ...currentDrag, moved: true, before: studio.beginInteraction() };
      }
      const dx = snapValue(world.x - currentDrag.startWorld.x, settings.snap);
      const dy = snapValue(world.y - currentDrag.startWorld.y, settings.snap);
      moveSelectedNodes(studio.project, currentDrag.originals, currentDrag.routes, dx, dy);
      return;
    }

    if (currentDrag.kind === 'marquee' || currentDrag.kind === 'zone') {
      drag = { ...currentDrag, current: world };
      return;
    }

    if (currentDrag.kind === 'zone-move') {
      if (!currentDrag.moved) {
        if (!beginThreshold(Math.hypot(world.x - currentDrag.startWorld.x, world.y - currentDrag.startWorld.y) * studio.ui.view.k)) return;
        drag = { ...currentDrag, moved: true, before: studio.beginInteraction() };
      }
      const zone = studio.project.zones.find(item => item.id === currentDrag.zoneId);
      if (!zone) return;
      zone.x = clamp(snapValue(currentDrag.origin.x + (world.x - currentDrag.startWorld.x), settings.snap), -100000, 100000);
      zone.y = clamp(snapValue(currentDrag.origin.y + (world.y - currentDrag.startWorld.y), settings.snap), -100000, 100000);
      return;
    }

    if (currentDrag.kind === 'zone-resize') {
      if (!currentDrag.moved) {
        if (!beginThreshold(Math.hypot(world.x - currentDrag.startWorld.x, world.y - currentDrag.startWorld.y) * studio.ui.view.k)) return;
        drag = { ...currentDrag, moved: true, before: studio.beginInteraction() };
      }
      const zone = studio.project.zones.find(item => item.id === currentDrag.zoneId);
      if (!zone) return;
      const rawWidth = currentDrag.originSize.width + (world.x - currentDrag.startWorld.x);
      const rawHeight = currentDrag.originSize.height + (world.y - currentDrag.startWorld.y);
      if (settings.snap) {
        const right = Math.round((zone.x + rawWidth) / 20) * 20;
        const bottom = Math.round((zone.y + rawHeight) / 20) * 20;
        zone.width = clamp(right - zone.x, 60, 20000);
        zone.height = clamp(bottom - zone.y, 60, 20000);
      } else {
        zone.width = clamp(Math.round(rawWidth), 60, 20000);
        zone.height = clamp(Math.round(rawHeight), 60, 20000);
      }
      return;
    }

    if (currentDrag.kind === 'route') {
      if (!currentDrag.moved) {
        if (!beginThreshold(Math.hypot(event.clientX - (svgEl?.getBoundingClientRect().left ?? 0) * 0, 0))) {
          // Use a world-space threshold so zoom does not change drag feel.
          if (Math.abs(world[currentDrag.axis] - currentDrag.startWorld[currentDrag.axis]) * studio.ui.view.k <= 2) return;
        }
        drag = { ...currentDrag, moved: true, before: studio.beginInteraction() };
      }
      const edge = studio.project.edges.find(item => item.id === currentDrag.edgeId);
      if (!edge) return;
      const delta = world[currentDrag.axis] - currentDrag.startWorld[currentDrag.axis];
      const tracks = currentDrag.startTracks.map(track => ({ ...track }));
      const startValue = tracks[currentDrag.index].value;
      tracks[currentDrag.index].value = clamp(snapValue(startValue + delta, settings.snap), -MAX_COORD, MAX_COORD);
      edge.routing = normalizeRouting({ tracks })!;
      return;
    }

    if (currentDrag.kind === 'wire-drag') {
      if (!currentDrag.moved && Math.hypot(event.clientX - currentDrag.startClient.x, event.clientY - currentDrag.startClient.y) > 4) {
        drag = { ...currentDrag, moved: true };
      }
      const hover = portTargetAt(event.clientX, event.clientY);
      const isSource = !!hover && hover.node === studio.ui.pending?.node && hover.port === studio.ui.pending?.port;
      const next = hover && !isSource ? hover : null;
      drag = { ...(drag && drag.kind === 'wire-drag' ? drag : currentDrag), cursor: world, hover: next };
      hoverPort = next;
    }
  }

  function finishPointer(event: PointerEvent, cancelled = false): void {
    if (event.pointerType === 'touch') touchPointers.delete(event.pointerId);
    const currentDrag = drag;
    if (!currentDrag) return;
    if (currentDrag.kind === 'pinch') {
      if (touchPointers.size < 2) drag = null;
      return;
    }
    drag = null;
    if (cancelled) {
      cancelDrag(currentDrag);
      release(event);
      return;
    }
    release(event);
    const world = studio.clientToWorld(event.clientX, event.clientY);

    if (currentDrag.kind === 'node') {
      if (currentDrag.moved) studio.finishInteraction(currentDrag.before);
      return;
    }
    if (currentDrag.kind === 'zone-move' || currentDrag.kind === 'zone-resize') {
      if (currentDrag.moved) studio.finishInteraction(currentDrag.before);
      return;
    }
    if (currentDrag.kind === 'route') {
      if (currentDrag.moved) studio.finishInteraction(currentDrag.before);
      return;
    }
    if (currentDrag.kind === 'marquee') {
      const box: Rect = {
        x: Math.min(currentDrag.start.x, world.x),
        y: Math.min(currentDrag.start.y, world.y),
        w: Math.abs(world.x - currentDrag.start.x),
        h: Math.abs(world.y - currentDrag.start.y)
      };
      if (box.w * studio.ui.view.k < 4 && box.h * studio.ui.view.k < 4) return;
      const ids = new Set(currentDrag.original);
      for (const node of studio.project.nodes) {
        if (rectsIntersect(box, nodeBounds(node, studio.project))) ids.add(node.id);
      }
      studio.ui.selection = [...ids];
      studio.ui.edgeId = null;
      studio.ui.zoneId = null;
      studio.ui.pending = null;
      return;
    }
    if (currentDrag.kind === 'zone') {
      const id = studio.drawZone(currentDrag.start, world);
      if (id) studio.setTool('select');
      return;
    }
    if (currentDrag.kind === 'wire-drag') {
      const target = portTargetAt(event.clientX, event.clientY);
      if (currentDrag.moved && target) studio.handlePort(target.node, target.port);
      hoverPort = null;
    }
  }

  function cancelDrag(currentDrag: Drag | null = drag): void {
    drag = null;
    hoverPort = null;
    if (!currentDrag) return;
    if ((currentDrag.kind === 'node' || currentDrag.kind === 'zone-move' || currentDrag.kind === 'zone-resize' || currentDrag.kind === 'route') && currentDrag.moved) {
      studio.cancelInteraction(currentDrag.before);
    }
    if (currentDrag.kind === 'wire-drag') studio.cancelWire(true);
  }

  function onPointerUp(event: PointerEvent): void {
    finishPointer(event, false);
  }

  function onPointerCancel(event: PointerEvent): void {
    finishPointer(event, true);
  }

  function onWheel(event: WheelEvent): void {
    if (!svgEl) return;
    event.preventDefault();
    if (event.shiftKey) {
      studio.ui.view = { ...studio.ui.view, x: studio.ui.view.x - event.deltaY, y: studio.ui.view.y - event.deltaX };
      return;
    }
    const factor = Math.exp(-clamp(event.deltaY, -250, 250) * 0.0017);
    studio.zoomAt(factor, event.clientX, event.clientY);
  }

  function enterNode(id: string): void {
    studio.selectNode(id);
  }

  function onNodeKeydown(event: KeyboardEvent, id: string): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    event.stopPropagation();
    studio.selectNode(id, event.shiftKey);
    if (event.key === 'Enter') {
      if (typeof window !== 'undefined' && window.innerWidth < 1024) studio.ui.mobileInspectorOpen = true;
      else studio.ui.inspectorOpen = true;
    }
  }

  function onNodeDblClick(event: MouseEvent, id: string): void {
    event.preventDefault();
    enterNode(id);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) studio.ui.mobileInspectorOpen = true;
    else studio.ui.inspectorOpen = true;
  }

  function onHandleKeydown(event: KeyboardEvent, edgeId: string, index: number, axis: 'x' | 'y', value: number): void {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const step = event.shiftKey ? 100 : settings.snap ? 20 : 1;
    const delta =
      axis === 'x'
        ? event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0
        : event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
    if (!delta) return;
    studio.setRouteTrack(edgeId, index, clamp(value + delta, -MAX_COORD, MAX_COORD));
    requestAnimationFrame(() => {
      svgEl?.querySelector<SVGGElement>(`[data-route-handle="${edgeId}"][data-segment-index="${index}"]`)?.focus();
    });
  }

  function onWindowKeydown(event: KeyboardEvent): void {
    if (isTypingTarget(event.target)) return;
    if (event.key === 'Escape' && drag) {
      event.preventDefault();
      event.stopPropagation();
      cancelDrag();
      return;
    }
    if (event.code === 'Space' && event.target === svgEl) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) spaceDown = true;
    }
  }

  function onWindowKeyup(event: KeyboardEvent): void {
    if (event.code === 'Space' && spaceDown) {
      spaceDown = false;
      event.preventDefault();
      event.stopPropagation();
    }
  }

  function onWindowBlur(): void {
    spaceDown = false;
    if (drag) cancelDrag();
    touchPointers.clear();
  }

  function openLibraryForEmpty(): void {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) studio.ui.mobileLibraryOpen = true;
    else studio.ui.libraryOpen = true;
  }

  function portTitle(port: CatalogPort): string {
    return portLabel(port);
  }

  onMount(() => {
    window.addEventListener('keydown', onWindowKeydown, true);
    window.addEventListener('keyup', onWindowKeyup, true);
    window.addEventListener('blur', onWindowBlur);
  });

  onDestroy(() => {
    window.removeEventListener('keydown', onWindowKeydown, true);
    window.removeEventListener('keyup', onWindowKeyup, true);
    window.removeEventListener('blur', onWindowBlur);
    if (drag && 'before' in drag && drag.before && drag.moved) studio.cancelInteraction(drag.before);
    else if (studio.ui.interacting) studio.ui.interacting = false;
  });
</script>

<div id="schematic-stage" class="absolute inset-0 overflow-hidden bg-[#f4f6fa]" bind:this={stageEl}>
  <svg
    bind:this={svgEl}
    id="schematic-svg"
    class="block h-full w-full touch-none select-none outline-none"
    xmlns="http://www.w3.org/2000/svg"
    tabindex="-1"
    role="group"
    aria-label={t('Interactive electrical diagram')}
    style="cursor: {cursorStyle};"
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    onpointercancel={onPointerCancel}
    onwheel={onWheel}
  >
    <defs>
      <filter id="node-shadow" x="-25%" y="-25%" width="150%" height="160%">
        <feDropShadow dx="0" dy="4" stdDeviation="5" flood-color="#0f172a" flood-opacity="0.08" />
      </filter>
      <pattern
        id="schematic-dots"
        width={gridStep}
        height={gridStep}
        x={gridOffsetX}
        y={gridOffsetY}
        patternUnits="userSpaceOnUse"
      >
        <circle cx={gridStep / 2} cy={gridStep / 2} r={clamp(gridStep * 0.045, 0.55, 1.3)} fill="#cbd5e1" />
      </pattern>
    </defs>

    <rect data-ui-only width="100%" height="100%" fill="#f4f6fa" />
    {#if settings.grid}
      <rect data-ui-only width="100%" height="100%" fill="url(#schematic-dots)" />
    {/if}

    <g
      id="schematic-viewport"
      transform="translate({studio.ui.view.x} {studio.ui.view.y}) scale({studio.ui.view.k})"
      font-family="'Inter Variable', Inter, ui-sans-serif, system-ui, sans-serif"
    >
      <!-- Zones -->
      {#each project.zones as zone (zone.id)}
        <g data-zone={zone.id}>
          <rect
            x={zone.x}
            y={zone.y}
            width={zone.width}
            height={zone.height}
            rx="22"
            fill={zone.color}
            fill-opacity="0.72"
            stroke="#c1cedd"
            stroke-opacity="0.65"
            stroke-width="1.2"
            pointer-events="none"
          />
          <g data-zone-title={zone.id} style="cursor: move;" pointer-events="all">
            <text
              x={zone.x + 18}
              y={zone.y + 22}
              font-size="10.5"
              font-weight="700"
              letter-spacing="0.09em"
              fill="#64748b"
              stroke="#ffffff"
              stroke-width="4"
              paint-order="stroke"
              stroke-linejoin="round"
            >{truncate(zone.label || t('Zone'), Math.max(12, Math.floor((zone.width - 40) / 7.1)))}</text>
          </g>
          {#if selectedZoneId === zone.id}
            <rect
              data-ui-only
              x={zone.x - 2}
              y={zone.y - 2}
              width={zone.width + 4}
              height={zone.height + 4}
              rx="24"
              fill="none"
              stroke="#2563eb"
              stroke-width="1.8"
              stroke-dasharray="6 4"
              pointer-events="none"
            />
            <g data-resize-zone={zone.id} data-ui-only transform="translate({zone.x + zone.width} {zone.y + zone.height})" style="cursor: nwse-resize;">
              <rect x="-8" y="-8" width="16" height="16" rx="5" fill="#2563eb" stroke="#ffffff" stroke-width="2" />
            </g>
          {/if}
        </g>
      {/each}

      <!-- Edge hit areas (under nodes) -->
      {#each edgeViews as view (view.edge.id)}
        <g>
          <path
            data-edge={view.edge.id}
            d={view.geometry.path}
            fill="none"
            stroke="transparent"
            stroke-width="18"
            stroke-linecap="round"
            stroke-linejoin="round"
            style="cursor: pointer;"
          />
          <path
            d={view.geometry.path}
            fill="none"
            stroke={view.color}
            stroke-width={view.edge.kind === 'ac' ? '2.2' : '2.5'}
            stroke-linecap="round"
            stroke-linejoin="round"
            pointer-events="none"
          />
        </g>
      {/each}

      <!-- Selection halo for the active edge -->
      {#if selectedEdgeView}
        <path
          data-ui-only
          d={selectedEdgeView.geometry.path}
          fill="none"
          stroke="#2563eb"
          stroke-opacity="0.22"
          stroke-width="8"
          stroke-linecap="round"
          stroke-linejoin="round"
          pointer-events="none"
        />
      {/if}

      <!-- Nodes -->
      {#each nodeViews as view (view.node.id)}
        <g
          data-node={view.node.id}
          transform="translate({view.node.x} {view.node.y})"
          role="button"
          tabindex="0"
          aria-label="{view.node.label} · {view.tag}"
          style="cursor: grab;"
          onkeydown={event => onNodeKeydown(event, view.node.id)}
          ondblclick={event => onNodeDblClick(event, view.node.id)}
        >
          {#if view.isNote}
            <rect
              x="0"
              y="0"
              width={view.w}
              height={view.h}
              rx="12"
              fill="#fffbeb"
              stroke="#f2d58c"
              stroke-width="1.2"
              filter="url(#node-shadow)"
            />
            <path d="M{view.w - 22},0 L{view.w},22 L{view.w - 22},22 Z" fill="#fde68a" pointer-events="none" />
            <text x="16" y="19" font-size="8.5" font-weight="800" letter-spacing="0.12em" fill="#b45309">NOTE</text>
            {#each view.labelLines as line, index (index)}
              <text x="16" y={37 + index * 15} font-size="12.2" font-weight="650" fill="#78350f">{line}</text>
            {/each}
            {#each view.noteLines as line, index (index)}
              <text x="16" y={55 + view.labelLines.length * 14 + index * 15} font-size="10.5" fill="#92400e">{line}</text>
            {/each}
          {:else}
            <rect
              x="0"
              y="0"
              width={view.w}
              height={view.h}
              rx="14"
              fill="#ffffff"
              stroke={view.selected ? '#93b4f6' : '#dbe4ef'}
              stroke-width="1.2"
              filter="url(#node-shadow)"
            />
            <rect x="0" y="0" width="4.5" height={view.h} rx="2.2" fill={view.color} opacity="0.85" pointer-events="none" />
            <rect x="14" y="14" width="36" height="36" rx="10" fill={view.color} fill-opacity="0.11" />
            <svg x="21" y="21" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={view.color} stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" pointer-events="none">
              {@html iconPath(view.icon)}
            </svg>
            <text x="58" y="19" font-size="8.8" font-weight="800" letter-spacing="0.08em" fill={view.color}>{truncate(view.tag, 14)}</text>
            {#each view.labelLines as line, index (index)}
              <text x="58" y={35 + index * 14.5} font-size="12" font-weight="650" fill="#0f172a">{line}</text>
            {/each}

            {#if view.isNetwork}
              <line x1="16" y1={view.networkStartY - 6} x2={view.w - 16} y2={view.networkStartY - 6} stroke="#e8edf4" stroke-width="1" />
              {#if view.networkLines.length}
                {#each view.networkLines as row, index (row.label)}
                  <text x="16" y={view.networkStartY + 12 + index * 16} font-size="8.4" font-weight="700" letter-spacing="0.08em" fill="#94a3b8">{row.label}</text>
                  <text x="16" y={view.networkStartY + 24 + index * 16} font-size="10.4" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" fill="#475569">{row.value}</text>
                {/each}
              {:else}
                <text x="16" y={view.networkStartY + 16} font-size="10" fill="#94a3b8">{t('No address entered')}</text>
              {/if}
              <text x="16" y={view.h - 12} font-size="9.2" fill="#94a3b8">{view.meta}</text>
            {:else}
              <text x="16" y={view.h - 13} font-size="9.3" fill="#7c8b9f">{view.meta}</text>
              {#if view.rating}
                <text x={view.w - 15} y={view.h - 13} text-anchor="end" font-size="9.3" font-weight="650" fill={view.color}>{view.rating}</text>
              {/if}
            {/if}

            {#if view.quantity > 1}
              <rect x={view.w - 42} y="11" width="29" height="18" rx="6" fill="#0f172a" />
              <text x={view.w - 27.5} y="23.5" text-anchor="middle" font-size="9.5" font-weight="750" fill="#ffffff">×{view.quantity}</text>
            {/if}
          {/if}

          {#if view.selected}
            <rect
              data-ui-only
              x="-4"
              y="-4"
              width={view.w + 8}
              height={view.h + 8}
              rx="18"
              fill="none"
              stroke="#2563eb"
              stroke-width="2"
              pointer-events="none"
            />
            <rect data-ui-only x={view.w - 2} y="-4" width="8" height="8" rx="2.5" fill="#2563eb" stroke="#ffffff" stroke-width="1.5" pointer-events="none" />
          {/if}
        </g>
      {/each}

      <!-- Wire labels -->
      {#each edgeViews as view (view.edge.id)}
        {#if view.label}
          <g pointer-events="none">
            <rect
              x={view.geometry.mid.x - Math.max(15, view.label.length * 3.35 + 10)}
              y={view.geometry.mid.y - 9}
              width={Math.max(30, view.label.length * 6.7 + 14)}
              height="18"
              rx="6"
              fill="#ffffff"
              fill-opacity="0.96"
              stroke="#dbe4ef"
              stroke-width="1"
            />
            <text x={view.geometry.mid.x} y={view.geometry.mid.y + 3.4} text-anchor="middle" font-size="9.2" font-weight="750" letter-spacing="0.02em" fill={view.color}>{truncate(view.label, 24)}</text>
          </g>
        {/if}
      {/each}

      <!-- Wire preview while dragging from a port -->
      {#if wirePreview}
        <path
          data-ui-only
          d={wirePreview.path}
          fill="none"
          stroke={wirePreview.color}
          stroke-width="2.3"
          stroke-linecap="round"
          stroke-linejoin="round"
          stroke-dasharray="7 5"
          pointer-events="none"
        />
        {#if drag?.kind === 'wire-drag'}
          <circle data-ui-only cx={drag.cursor.x} cy={drag.cursor.y} r="4" fill={wirePreview.color} pointer-events="none" />
        {/if}
      {/if}

      <!-- Ports -->
      {#each portViews as view (view.node.id + ':' + view.port.id)}
        <g
          data-port
          data-owner={view.node.id}
          data-port-id={view.port.id}
          transform="translate({view.pos.x} {view.pos.y})"
          style="cursor: crosshair;"
        >
          <circle r="15" fill="transparent" />
          {#if view.pending || view.hover}
            <circle
              data-ui-only
              r={view.pending ? 11.5 : 9.5}
              fill={view.pending ? view.color : 'transparent'}
              fill-opacity={view.pending ? 0.14 : 0}
              stroke={view.pending ? view.color : view.compatible === false ? '#ef4444' : '#2563eb'}
              stroke-width="1.6"
              stroke-dasharray={view.pending ? '3 3' : undefined}
              pointer-events="none"
            />
          {/if}
          <circle
            r={view.pending ? 6.8 : 5.5}
            fill={view.pending ? view.color : '#ffffff'}
            stroke={view.pending ? '#ffffff' : view.color}
            stroke-width="2"
            pointer-events="none"
          />
        </g>
      {/each}

      <!-- Route handles for the selected edge -->
      {#if selectedEdgeView}
        {#each selectedEdgeView.geometry.segments as segment (segment.index)}
          {#if segment.length > 5}
            <g
              data-route-handle={selectedEdgeView.edge.id}
              data-segment-index={segment.index}
              data-axis={segment.axis}
              transform="translate({segment.mid.x} {segment.mid.y})"
              role="slider"
              tabindex="0"
              aria-label={t('Move segment')}
              aria-valuenow={segment.value}
              aria-valuemin={-MAX_COORD}
              aria-valuemax={MAX_COORD}
              style="cursor: {segment.axis === 'x' ? 'ew-resize' : 'ns-resize'};"
              onkeydown={event => onHandleKeydown(event, selectedEdgeView.edge.id, segment.index, segment.axis, segment.value)}
            >
              <rect data-ui-only x="-7.5" y="-7.5" width="15" height="15" rx="4.5" fill="#ffffff" stroke="#2563eb" stroke-width="1.8" />
              <rect data-ui-only x="-2.5" y="-2.5" width="5" height="5" rx="1.2" fill="#2563eb" />
            </g>
          {/if}
        {/each}
      {/if}

      <!-- Selection marquee / zone preview -->
      {#if previewRect}
        <rect
          data-ui-only
          x={previewRect.x}
          y={previewRect.y}
          width={previewRect.w}
          height={previewRect.h}
          rx="4"
          fill={drag?.kind === 'zone' ? '#2563eb' : '#0ea5e9'}
          fill-opacity="0.08"
          stroke={drag?.kind === 'zone' ? '#2563eb' : '#0284c7'}
          stroke-width="1.4"
          stroke-dasharray="6 4"
          pointer-events="none"
        />
      {/if}
    </g>
  </svg>

  <!-- Context hint (not part of the drawing) -->
  <div class="pointer-events-none absolute left-4 top-3 z-10 max-w-[min(380px,52vw)] select-none sm:left-5 sm:top-4">
    <p class="text-[9.5px] font-bold uppercase tracking-[0.16em] text-slate-400">{t('YOUR INSTALLATION AT A GLANCE')}</p>
    <p class="mt-0.5 text-[11px] font-medium text-slate-500">{hint}</p>
  </div>

  <!-- Wire guide -->
  {#if studio.ui.tool === 'wire'}
    <div class="pointer-events-none absolute left-1/2 top-3 z-20 w-[min(92%,520px)] -translate-x-1/2 sm:top-4">
      <div class="pointer-events-auto flex flex-wrap items-center gap-2 rounded-2xl border border-blue-200/90 bg-white/95 px-3 py-2 shadow-pop backdrop-blur-sm">
        <span class="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-blue-600 text-xs font-bold text-white">{studio.ui.pending ? '2' : '1'}</span>
        <div class="min-w-0 flex-1">
          <strong class="block truncate text-xs font-semibold text-slate-800">{studio.ui.pending ? t('Click the destination port') : t('Click the starting port')}</strong>
          <small class="block truncate text-[10.5px] text-slate-500">
            {pendingInfo ? t('From: {source}', { source: `${pendingInfo.node.tag} · ${portTitle(pendingInfo.port)}` }) : t('Two clicks, and the line is drawn automatically.')}
          </small>
        </div>
        {#if studio.ui.pending}
          <button type="button" class="btn btn-ghost btn-sm" onclick={() => studio.cancelWire()}>{t('Cancel starting port')}</button>
        {/if}
        <button type="button" class="btn btn-secondary btn-sm" onclick={() => studio.cancelWire(true)}>{t('Done')}</button>
      </div>
    </div>
  {/if}

  <!-- Empty state -->
  {#if isEmpty}
    <div class="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
      <div class="flex max-w-[330px] flex-col items-center text-center">
        <span class="mb-4 grid h-16 w-16 place-items-center rounded-2xl border border-slate-200 bg-white text-blue-600 shadow-panel">
          <Icon name="diagram" size={30} />
        </span>
        <h2 class="text-xl font-semibold tracking-tight text-slate-800">{t('Your diagram starts here')}</h2>
        <p class="mt-2 text-xs leading-relaxed text-slate-500">{t('Add your first component from the library, then connect its terminals.')}</p>
        <button type="button" class="btn btn-primary btn-sm pointer-events-auto mt-4" onclick={openLibraryForEmpty}>
          {t('Choose a component')}
        </button>
      </div>
    </div>
  {/if}

  <!-- Drawing tool dock -->
  <div class="absolute left-2.5 top-1/2 z-10 flex -translate-y-1/2 flex-col gap-0.5 rounded-2xl border border-slate-200/90 bg-white/95 p-1.5 shadow-panel backdrop-blur-sm sm:left-4" role="toolbar" aria-label={t('Drawing tools')}>
    <button type="button" class="btn btn-icon btn-sm {studio.ui.tool === 'select' ? 'bg-slate-900 text-white hover:bg-slate-800 hover:text-white' : 'btn-ghost'}" title={t('Select · V')} aria-label={t('Select and move')} aria-pressed={studio.ui.tool === 'select'} onclick={() => studio.setTool('select')}>
      <Icon name="select" size={17} />
    </button>
    <button type="button" class="btn btn-icon btn-sm {studio.ui.tool === 'pan' ? 'bg-slate-900 text-white hover:bg-slate-800 hover:text-white' : 'btn-ghost'}" title={t('Pan view · H')} aria-label={t('Pan the view')} aria-pressed={studio.ui.tool === 'pan'} onclick={() => studio.setTool('pan')}>
      <Icon name="hand" size={18} />
    </button>
    <div class="my-1 h-px w-full bg-slate-100" aria-hidden="true"></div>
    <button type="button" class="btn btn-icon btn-sm {studio.ui.tool === 'wire' ? 'bg-blue-600 text-white hover:bg-blue-700 hover:text-white' : 'btn-ghost'}" title={t('Create connection · W')} aria-label={t('Create a connection')} aria-pressed={studio.ui.tool === 'wire'} onclick={() => studio.setTool('wire')}>
      <Icon name="wire" size={18} />
    </button>
    <button type="button" class="btn btn-icon btn-sm {studio.ui.tool === 'zone' ? 'bg-blue-600 text-white hover:bg-blue-700 hover:text-white' : 'btn-ghost'}" title={t('Draw an area · Z')} aria-label={t('Draw an area')} aria-pressed={studio.ui.tool === 'zone'} onclick={() => studio.setTool('zone')}>
      <Icon name="zone" size={17} />
    </button>
    <button type="button" class="btn btn-icon btn-sm {studio.ui.tool === 'note' ? 'bg-blue-600 text-white hover:bg-blue-700 hover:text-white' : 'btn-ghost'}" title={t('Add a note · N')} aria-label={t('Add a note')} aria-pressed={studio.ui.tool === 'note'} onclick={() => studio.setTool('note')}>
      <Icon name="note" size={17} />
    </button>
    <div class="my-1 h-px w-full bg-slate-100" aria-hidden="true"></div>
    <button type="button" class="btn btn-icon btn-sm btn-ghost" title={t('Undo · Ctrl+Z')} aria-label={t('Cancel')} disabled={!studio.canUndo} onclick={() => studio.undo()}>
      <Icon name="undo" size={17} />
    </button>
    <button type="button" class="btn btn-icon btn-sm btn-ghost" title={t('Redo · Ctrl+Shift+Z')} aria-label={t('Redo')} disabled={!studio.canRedo} onclick={() => studio.redo()}>
      <Icon name="redo" size={17} />
    </button>
  </div>

  <!-- Zoom / view dock -->
  <div class="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-0.5 rounded-2xl border border-slate-200/90 bg-white/95 p-1 shadow-panel backdrop-blur-sm" role="toolbar" aria-label={t('Zoom and display')}>
    <button type="button" class="btn btn-ghost btn-icon btn-sm" title={t('Zoom out')} aria-label={t('Zoom out')} onclick={() => studio.zoomAt(1 / 1.2)}>
      <Icon name="zoom_out" size={16} />
    </button>
    <button type="button" class="h-8 min-w-[48px] rounded-lg px-1.5 text-[11px] font-semibold tabular-nums text-slate-600 transition hover:bg-slate-100" title={t('Reset to 100%')} aria-label={t('Reset zoom to 100%')} onclick={() => studio.resetZoom()}>
      {Math.round(studio.ui.view.k * 100)} %
    </button>
    <button type="button" class="btn btn-ghost btn-icon btn-sm" title={t('Zoom in')} aria-label={t('Zoom in')} onclick={() => studio.zoomAt(1.2)}>
      <Icon name="zoom_in" size={16} />
    </button>
    <div class="mx-1 h-5 w-px bg-slate-200" aria-hidden="true"></div>
    <button type="button" class="btn btn-ghost btn-icon btn-sm" title={t('Fit to view · F')} aria-label={t('Fit diagram to view')} onclick={() => studio.fitActiveView()}>
      <Icon name="fit" size={17} />
    </button>
    <div class="mx-1 h-5 w-px bg-slate-200" aria-hidden="true"></div>
    <button type="button" class="btn btn-icon btn-sm {settings.grid ? 'bg-blue-50 text-blue-600' : 'btn-ghost'}" title={t('Show grid')} aria-label={t('Show or hide grid')} aria-pressed={settings.grid} onclick={() => studio.updateSettingsField('grid', !settings.grid)}>
      <Icon name="table" size={16} />
    </button>
    <button type="button" class="btn btn-icon btn-sm {settings.snap ? 'bg-blue-50 text-blue-600' : 'btn-ghost'}" title={t('Snap to grid')} aria-label={t('Enable or disable snapping to grid')} aria-pressed={settings.snap} onclick={() => studio.updateSettingsField('snap', !settings.snap)}>
      <Icon name="magnet" size={16} />
    </button>
  </div>
</div>
