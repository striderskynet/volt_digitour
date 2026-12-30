import type { Board, CatalogItem, CatalogPort, DiagramNode, Edge, Mount, NodeProps, PortKind, PortSide, Project, Routing, WireRoute, Zone } from '../types';
import { BUILTIN_BY_ID, CATEGORY_BY_ID, ICONS } from '../data';
import { getLanguage, t } from '../i18n.svelte';
import { asString, isRecord, uidPattern } from '../utils';
import { catalogName, localizedDefaults } from './catalog';
import {
  DEVICE_FACES,
  DIFFERENTIAL_TYPES,
  LABEL_ICONS,
  MAX_PANEL_ICONS,
  PANEL_LABEL_MODES,
  normalizeDeviceProps,
  normalizePanelLabelProps,
  validateQuantity
} from './devices';
import { isWireKind } from './kinds';
import { halfModule, blankNodeProps } from './nodes';
import {
  NETWORK_DEFAULTS,
  effectivePorts,
  normalizeNetworkProps,
  supportsPortCount,
  validateNetworkLink,
  validatePortCount
} from './network';
import { MAX_BOARDS, MAIN_BOARD_ID, emptyProject } from './templates';
import { normalizeRouting } from './routing';
import { normalizeNodePorts } from './ports';

const MAX_NODES = 2500;
const MAX_EDGES = 6000;
const MAX_ZONES = 250;
const MAX_CUSTOM = 500;
const MAX_ROUTING_COORD = 1_000_000;
const SIDES: PortSide[] = ['top', 'bottom', 'left', 'right'];
const PORT_KINDS: PortKind[] = ['ac', 'dc', 'signal', 'audio', 'earth', 'any', 'ethernet', 'wifi', 'fiber'];
const TEXT_KEYS = [
  'rating', 'poles', 'voltage', 'power', 'capacity', 'location', 'notes', 'curve', 'sensitivity',
  'circuit', 'reference', 'manufacturer', 'price', 'panelLabel', 'usageIcon'
];
const CUSTOM_TEXT_KEYS = [...TEXT_KEYS, 'text', 'differentialType'];

function finiteNumber(value: unknown, min: number, max: number, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) throw new Error(`${label} ${t('is invalid.')}`);
  return value;
}

function integerNumber(value: unknown, min: number, max: number, label: string): number {
  finiteNumber(value, min, max, label);
  if (!Number.isInteger(value)) throw new Error(`${label} ${t('is invalid.')}`);
  return value as number;
}

function safeId(value: unknown, label: string): string {
  if (typeof value !== 'string' || !uidPattern.test(value)) throw new Error(`${label} ${t('is invalid.')}`);
  return value;
}

function safeTextOr(value: unknown, fallback: string, max: number): string {
  const result = asString(value, max).trim();
  return result || fallback;
}

function validateLabelHeight(value: unknown): number {
  const n = finiteNumber(value, 12, 40, t('Label strip height'));
  if (!Number.isInteger(n * 2)) throw new Error(t('Label strip height') + ' ' + t('is invalid.'));
  return n;
}

function validateDefaultProps(raw: unknown, id: string, modules: number, def: CatalogItem | null): NodeProps {
  const input = isRecord(raw) ? raw : {};
  const props: NodeProps = {};
  for (const key of CUSTOM_TEXT_KEYS) {
    props[key] = asString(input[key], key === 'notes' ? 2000 : 150);
  }
  if (!(DIFFERENTIAL_TYPES as readonly string[]).includes(String(props.differentialType))) throw new Error(t('Invalid RCD type.'));
  if (!LABEL_ICONS.some(([icon]) => icon === String(props.usageIcon))) throw new Error(t('Invalid circuit icon.'));
  Object.assign(props, normalizePanelLabelProps(input));
  Object.assign(props, normalizeNetworkProps(input));
  Object.assign(props, normalizeDeviceProps(input, {}));
  if (props.deviceFace === 'service_breaker' && modules > 0) throw new Error(t('The service breaker enclosure is placed off the DIN rail (width 0).'));
  props.quantity = validateQuantity(input.quantity, { type: id, modules, props }, def);
  return props;
}

function validateBoards(raw: Record<string, any>): Board[] {
  if (!raw.board) throw new Error(t('Distribution board configuration is missing.'));
  if (raw.additionalBoards !== undefined && !Array.isArray(raw.additionalBoards)) throw new Error(t('Invalid panel list.'));
  const list = [raw.board, ...(raw.additionalBoards ?? [])];
  if (list.length > MAX_BOARDS) throw new Error(t('A project can contain up to 24 panels.'));
  const seen = new Set<string>();
  return list.map((item, index) => {
    if (!isRecord(item)) throw new Error(t('Invalid panel configuration.'));
    const id = item.id ?? (index === 0 ? MAIN_BOARD_ID : '');
    if (typeof id !== 'string' || !uidPattern.test(id) || seen.has(id)) throw new Error(t('Invalid or duplicate panel ID.'));
    seen.add(id);
    const rows = integerNumber(item.rows, 1, 12, t('Number of rows'));
    const columns = integerNumber(item.columns, 1, 72, t('Number of modules'));
    return {
      id,
      name: safeTextOr(item.name, t('Panel {number}', { number: index + 1 }), 100),
      rows,
      columns,
      labelHeightMm: validateLabelHeight(item.labelHeightMm ?? 20),
      rowLabels: Array.from({ length: rows }, (_, rowIndex) => safeTextOr(item.rowLabels?.[rowIndex], `${t('Row ')}${rowIndex + 1}`, 100))
    };
  });
}

function validatePorts(raw: unknown): CatalogPort[] {
  const list = raw ?? [
    { id: 'in', label: 'Input', labelEs: 'Entrada', side: 'top', kind: 'any' },
    { id: 'out', label: 'Output', labelEs: 'Salida', side: 'bottom', kind: 'any' }
  ];
  if (!Array.isArray(list) || list.length > 12 || !list.length) throw new Error(t('Invalid custom terminals.'));
  const seen = new Set<string>();
  return list.map(item => {
    if (!isRecord(item) || typeof item.id !== 'string' || !/^[a-zA-Z0-9_-]{1,40}$/.test(item.id) || seen.has(item.id)) {
      throw new Error(t('Invalid terminal ID.'));
    }
    seen.add(item.id);
    const label = asString(item.labelEn, 50) || asString(item.label, 50) || item.id;
    return {
      id: item.id,
      label,
      labelEs: asString(item.labelEs, 50) || label,
      side: SIDES.includes(item.side) ? item.side : 'top',
      kind: PORT_KINDS.includes(item.kind) ? item.kind : 'any'
    };
  });
}

function validateCustom(rawCustom: unknown): CatalogItem[] {
  if (rawCustom === undefined) return [];
  if (!Array.isArray(rawCustom) || rawCustom.length > MAX_CUSTOM) throw new Error(t('The project exceeds the size limits or has an invalid structure.'));
  const seen = new Set<string>();
  const custom: CatalogItem[] = [];
  for (const item of rawCustom) {
    if (!isRecord(item)) throw new Error(t('Invalid or duplicate custom component ID.'));
    const id = safeId(item.id, t('Invalid or duplicate custom component ID.'));
    if (id === '__note' || BUILTIN_BY_ID[id] || seen.has(id)) throw new Error(t('Invalid or duplicate custom component ID.'));
    seen.add(id);
    const modules = halfModule(item.modules ?? 0, 0, 72, t('Component width'));
    const ports = validatePorts(item.ports);
    const name = asString(item.nameEn, 120) || asString(item.name, 120) || t('Custom');
    const description = asString(item.descriptionEn, 500) || asString(item.description, 500);
    const defaultsInput = item.defaultsEn ?? item.defaults;
    const defaultsEsInput = item.defaultsEs ?? defaultsInput;
    const draft: CatalogItem = {
      id,
      name,
      nameEs: asString(item.nameEs, 120) || name,
      category: CATEGORY_BY_ID[item.category] ? item.category : 'custom',
      icon: ICONS[item.icon] ? item.icon : 'box',
      description,
      descriptionEs: asString(item.descriptionEs, 500) || description,
      modules,
      ports,
      defaults: {},
      defaultsEs: {}
    };
    draft.defaults = validateDefaultProps(defaultsInput, id, modules, draft);
    draft.defaultsEs = validateDefaultProps(defaultsEsInput, id, modules, draft);
    custom.push(draft);
  }
  return custom;
}

function validateNodeProps(raw: unknown, def: CatalogItem | null, node: Pick<DiagramNode, 'type' | 'modules'>): NodeProps {
  const input = isRecord(raw) ? raw : {};
  const defaults = def ? localizedDefaults(def) : {};
  const props: NodeProps = blankNodeProps();
  for (const key of TEXT_KEYS) {
    const limit = ['text', 'notes'].includes(key) ? 6000 : 253;
    props[key] = asString(input[key] ?? defaults[key] ?? '', limit);
  }
  props.differentialType = asString(input.differentialType ?? defaults.differentialType ?? '', 8);
  if (!(DIFFERENTIAL_TYPES as readonly string[]).includes(props.differentialType)) throw new Error(t('Invalid RCD type.'));
  if (!LABEL_ICONS.some(([icon]) => icon === props.usageIcon)) throw new Error(t('Invalid circuit icon.'));
  Object.assign(props, normalizePanelLabelProps({ ...defaults, ...input }));
  Object.assign(props, normalizeNetworkProps(input));
  Object.assign(props, normalizeDeviceProps(input, defaults));
  if (supportsPortCount(def)) props.portCount = validatePortCount(input.portCount ?? defaults.portCount, def);
  const customPorts = normalizeNodePorts(input.ports);
  if (customPorts !== undefined) props.ports = customPorts;
  if (node.type !== '__note') {
    if ((props.deviceFace || defaults.deviceFace) === 'service_breaker' && node.modules) {
      throw new Error(t('The service breaker enclosure is placed off the DIN rail (width 0).'));
    }
    props.quantity = validateQuantity(input.quantity !== undefined ? input.quantity : defaults.quantity, node, def);
  }
  return props;
}

function validateNodes(rawNodes: unknown[], boards: Board[], mainBoardId: string, types: Map<string, CatalogItem>): DiagramNode[] {
  const nodes: DiagramNode[] = [];
  const ids = new Set<string>();
  const occupied = new Set<string>();
  const boardMap = new Map(boards.map(board => [board.id, board]));
  for (const item of rawNodes) {
    if (!isRecord(item) || typeof item.id !== 'string' || !item.id || item.id.length > 100 || ids.has(item.id)) {
      throw new Error(t('Unknown component or duplicate ID.'));
    }
    ids.add(item.id);
    const type = item.type;
    if (typeof type !== 'string' || (type !== '__note' && !types.has(type))) throw new Error(t('Unknown component or duplicate ID.'));
    const def = type === '__note' ? null : types.get(type) ?? null;
    const x = finiteNumber(item.x, -100000, 100000, t('X position'));
    const y = finiteNumber(item.y, -100000, 100000, t('Y position'));
    if (type === '__note') {
      nodes.push({
        id: item.id,
        type,
        x,
        y,
        label: safeTextOr(item.label, t('Note'), 150),
        tag: '',
        props: { text: asString(item.props?.text, 6000) },
        modules: 0,
        mount: null,
        width: finiteNumber(item.width ?? 220, 100, 2000, t('Width')),
        height: finiteNumber(item.height ?? 120, 60, 2000, t('Height'))
      });
      continue;
    }
    const modules = halfModule(item.modules ?? def?.modules ?? 0, 0, 72, t('Module width'));
    const props = validateNodeProps(item.props, def, { type, modules });
    let mount: Mount | null = null;
    if (item.mount !== undefined && item.mount !== null) {
      if (!isRecord(item.mount)) throw new Error(t('Invalid panel configuration.'));
      if (!modules) throw new Error(t('A non-modular component cannot be mounted on a DIN rail.'));
      const target = boardMap.get(item.mount.boardId ?? mainBoardId);
      if (!target) throw new Error(t('A device refers to a missing panel.'));
      const row = integerNumber(item.mount.row, 0, target.rows - 1, t('Row'));
      const col = halfModule(item.mount.col, 0, target.columns - modules, t('Slot'));
      for (let k = col * 2; k < (col + modules) * 2; k++) {
        const key = `${target.id}:${row}:${k}`;
        if (occupied.has(key)) throw new Error(t('Two devices occupy the same board slot.'));
        occupied.add(key);
      }
      mount = target.id === mainBoardId ? { row, col } : { boardId: target.id, row, col };
    }
    nodes.push({
      id: item.id,
      type,
      x,
      y,
      label: safeTextOr(item.label, catalogName(def) || t('Note'), 150),
      tag: asString(item.tag, 50),
      props,
      modules,
      mount
    });
  }
  return nodes;
}

function validateEdges(rawEdges: unknown[], nodes: DiagramNode[], types: Map<string, CatalogItem>): Edge[] {
  const nodeMap = new Map(nodes.map(node => [node.id, node]));
  const portMap = new Map(nodes.map(node => [node.id, node.type === '__note' ? [] : effectivePorts(types.get(node.type) ?? null, node.props)]));
  const ids = new Set<string>();
  return rawEdges.map(item => {
    if (!isRecord(item) || typeof item.id !== 'string' || !item.id || item.id.length > 100 || ids.has(item.id)) throw new Error(t('Invalid connection ID.'));
    ids.add(item.id);
    for (const end of [item.from, item.to]) {
      const node = isRecord(end) ? nodeMap.get(end.node) : undefined;
      if (!node || !portMap.get(node.id)?.some(port => port.id === end.port)) throw new Error(t('A connection refers to a missing terminal or component.'));
    }
    if (item.from.node === item.to.node || !isWireKind(item.kind)) throw new Error(t('Invalid connection.'));
    const fromPort = portMap.get(item.from.node)!.find(port => port.id === item.from.port)!;
    const toPort = portMap.get(item.to.node)!.find(port => port.id === item.to.port)!;
    validateNetworkLink(fromPort, toPort, item.kind);
    const routing: Routing | null = normalizeRouting(item.routing);
    const route: WireRoute = ['horizontal', 'vertical'].includes(item.route) ? item.route : 'auto';
    return {
      id: item.id,
      from: { node: item.from.node, port: item.from.port },
      to: { node: item.to.node, port: item.to.port },
      kind: item.kind,
      label: asString(item.label, 150),
      section: asString(item.section, 50),
      cable: asString(item.cable, 100),
      speed: asString(item.speed, 100),
      route,
      offset: finiteNumber(item.offset ?? 0, -MAX_ROUTING_COORD, MAX_ROUTING_COORD, t('Connection offset')),
      ...(routing ? { routing } : {})
    };
  });
}

function validateZones(rawZones: unknown): Zone[] {
  if (rawZones === undefined) return [];
  if (!Array.isArray(rawZones) || rawZones.length > MAX_ZONES) throw new Error(t('The project exceeds the size limits or has an invalid structure.'));
  const ids = new Set<string>();
  return rawZones.map(item => {
    if (!isRecord(item) || typeof item.id !== 'string' || !item.id || item.id.length > 100 || ids.has(item.id)) throw new Error(t('Invalid zone ID.'));
    ids.add(item.id);
    return {
      id: item.id,
      label: asString(item.label, 150),
      x: finiteNumber(item.x, -100000, 100000, t('Zone position')),
      y: finiteNumber(item.y, -100000, 100000, t('Zone position')),
      width: finiteNumber(item.width, 60, 20000, t('Zone width')),
      height: finiteNumber(item.height, 60, 20000, t('Zone height')),
      color: /^#[0-9a-fA-F]{6}$/.test(String(item.color)) ? String(item.color) : '#eaf1fb'
    };
  });
}

/** Validate and sanitize an imported or persisted project. Only v1 projects are accepted. */
export function validateProject(raw: unknown): Project {
  if (!isRecord(raw) || raw.format !== 'volt-studio' || raw.version !== 1) {
    throw new Error(t('This file is not a compatible Volt Studio project (version 1).'));
  }
  if (
    !Array.isArray(raw.nodes) || raw.nodes.length > MAX_NODES ||
    !Array.isArray(raw.edges) || raw.edges.length > MAX_EDGES ||
    (raw.zones !== undefined && !Array.isArray(raw.zones)) ||
    (raw.custom !== undefined && !Array.isArray(raw.custom)) ||
    (raw.custom?.length ?? 0) > MAX_CUSTOM
  ) {
    throw new Error(t('The project exceeds the size limits or has an invalid structure.'));
  }
  const out = emptyProject(asString(raw.name, 120) || t('Imported project'));
  out.id = asString(raw.id, 100) || out.id;
  out.createdAt = asString(raw.createdAt, 40) || out.createdAt;
  out.modifiedAt = asString(raw.modifiedAt, 40) || out.modifiedAt;
  out.custom = validateCustom(raw.custom);
  const types = new Map<string, CatalogItem>([...Object.values(BUILTIN_BY_ID), ...out.custom].map(def => [def.id, def]));
  const boards = validateBoards(raw);
  out.board = boards[0];
  out.additionalBoards = boards.slice(1);
  out.nodes = validateNodes(raw.nodes, boards, out.board.id, types);
  out.edges = validateEdges(raw.edges, out.nodes, types);
  out.zones = validateZones(raw.zones);
  const settings = isRecord(raw.settings) ? raw.settings : {};
  out.settings = {
    language: settings.language === 'es' ? 'es' : settings.language === 'en' ? 'en' : getLanguage(),
    grid: settings.grid !== false,
    snap: settings.snap !== false,
    wireLabels: settings.wireLabels !== false,
    panelColumns: integerNumber(settings.panelColumns ?? 2, 1, 3, t('Panel arrangement'))
  };
  return out;
}
