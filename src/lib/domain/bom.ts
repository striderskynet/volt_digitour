import type { CatalogItem, DiagramNode, NodeProps, Project } from '../types';
import { catalogName, categoryName, categoryOf, definitionOf } from './catalog';
import { differentialType, quantityOf } from './devices';
import { isNetworkDevice } from './geometry';
import { NETWORK_KEYS, isNetworkNode, isPassive } from './network';
import { getLanguage, t } from '../i18n.svelte';
import { normalizeText } from '../utils';

export interface BomRow {
  key: string;
  type: string;
  name: string;
  hostname: string;
  ip: string;
  mac: string;
  networkProps: Record<string, string>;
  category: string;
  icon: string;
  quantity: number;
  tags: string[];
  locations: string[];
  rating: string;
  voltage: string;
  power: string;
  capacity: string;
  curve: string;
  sensitivity: string;
  differentialType: string;
  reference: string;
  manufacturer: string;
  price: number;
  hasPrice: boolean;
  modules: number;
}

function cleanPrice(value: unknown): { price: number; hasPrice: boolean } {
  const text = value === undefined || value === null ? '' : String(value).trim();
  if (!text) return { price: 0, hasPrice: false };
  const price = Number(text);
  return Number.isFinite(price) && price >= 0 ? { price, hasPrice: true } : { price: 0, hasPrice: false };
}

export function bomRows(project: Pick<Project, 'nodes' | 'custom'>): BomRow[] {
  const groups = new Map<string, BomRow>();
  for (const node of project.nodes.filter(n => n.type !== '__note')) {
    const def = definitionOf(project, node) as CatalogItem;
    const network = isNetworkDevice(node, project) && !isPassive(def);
    const key = JSON.stringify([
      node.type,
      node.props.rating,
      node.props.poles,
      node.props.voltage,
      node.props.power,
      node.props.capacity,
      node.props.curve,
      node.props.sensitivity,
      differentialType(node, def),
      node.props.reference,
      node.props.manufacturer,
      node.props.price,
      node.modules,
      network ? node.id : null
    ]);
    const existing = groups.get(key);
    if (existing) {
      existing.quantity += quantityOf(node);
      existing.tags.push(node.tag);
      if (node.props.location && !existing.locations.includes(node.props.location)) existing.locations.push(node.props.location);
      continue;
    }
    const { price, hasPrice } = cleanPrice(node.props.price);
    const networkProps: Record<string, string> = {};
    if (network) for (const prop of NETWORK_KEYS) networkProps[prop] = String(node.props[prop] ?? '');
    groups.set(key, {
      key,
      type: node.type,
      name: network ? node.label : catalogName(def),
      hostname: isPassive(def) ? '' : String(node.props.hostname ?? ''),
      ip: isPassive(def) ? '' : String(node.props.ip ?? ''),
      mac: isPassive(def) ? '' : String(node.props.mac ?? ''),
      networkProps,
      category: categoryName(categoryOf(def)),
      icon: def?.icon ?? 'box',
      quantity: quantityOf(node),
      tags: [node.tag],
      locations: node.props.location ? [node.props.location] : [],
      rating: String(node.props.rating ?? ''),
      voltage: String(node.props.voltage ?? ''),
      power: String(node.props.power ?? ''),
      capacity: String(node.props.capacity ?? ''),
      curve: String(node.props.curve ?? ''),
      sensitivity: String(node.props.sensitivity ?? ''),
      differentialType: differentialType(node, def),
      reference: String(node.props.reference ?? ''),
      manufacturer: String(node.props.manufacturer ?? ''),
      price,
      hasPrice,
      modules: node.modules
    });
  }
  return [...groups.values()];
}

export function filterBomRows(rows: BomRow[], search: string): BomRow[] {
  const query = normalizeText(search);
  if (!query) return rows;
  return rows.filter(row =>
    normalizeText(
      [row.name, row.category, row.tags.join(' '), row.reference, row.manufacturer, row.locations.join(' '), row.hostname, row.ip, row.mac].join(' ')
    ).includes(query)
  );
}

export function networkNodes(project: Pick<Project, 'nodes' | 'custom'>): DiagramNode[] {
  return project.nodes.filter(node => {
    if (node.type === '__note') return false;
    const def = definitionOf(project, node);
    return isNetworkNode(node, def) && !isPassive(def);
  });
}

export function filterNetworkNodes(nodes: DiagramNode[], search: string, project: Pick<Project, 'custom'>): DiagramNode[] {
  const query = normalizeText(search);
  if (!query) return nodes;
  return nodes.filter(node => {
    const def = definitionOf(project, node);
    return normalizeText([node.label, node.tag, catalogName(def), ...NETWORK_KEYS.map(key => node.props[key] ?? '')].join(' ')).includes(query);
  });
}

export function inventoryStats(project: Pick<Project, 'nodes' | 'custom'>): { count: number; networkCount: number; total: number; priced: number } {
  const rows = bomRows(project);
  return {
    count: rows.reduce((sum, row) => sum + row.quantity, 0),
    networkCount: networkNodes(project).length,
    total: rows.reduce((sum, row) => sum + row.quantity * row.price, 0),
    priced: rows.reduce((sum, row) => sum + (row.hasPrice ? row.quantity : 0), 0)
  };
}

const NETWORK_HEADERS = [
  'Hostname', 'IP address', 'MAC address', 'Subnet mask / prefix', 'Gateway', 'DNS servers',
  'VLAN', 'Wi-Fi SSID', 'Link speed', 'IP addressing', 'Network notes'
];

export function networkCsvHead(): string[] {
  return NETWORK_HEADERS.map(header => t(header));
}

export function networkCsvValues(props: NodeProps | Record<string, string>): string[] {
  return NETWORK_KEYS.map(key => String((props as Record<string, unknown>)[key] ?? ''));
}

export function csvCell(value: unknown): string {
  let text = String(value ?? '');
  if (/^(?:\s*[=+\-@]|[\t\r\n])/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function buildBomCsv(project: Pick<Project, 'nodes' | 'custom'>): string {
  const lang = getLanguage();
  const headers = [
    t('Category'), t('Component'), t('Tags'), t('Rooms'), t('Quantity'), t('Current rating (A)'), t('Voltage'),
    t('Power'), t('Capacity'), t('Trip curve'), t('Residual-current sensitivity'), t('RCD type'),
    t('Modules per device'), t('Manufacturer'), t('Reference'), t('Unit price EUR'), t('Total EUR'),
    ...networkCsvHead()
  ];
  const lines: unknown[][] = [headers];
  for (const row of bomRows(project)) {
    const decimal = (value: number) => String(value).replace('.', lang === 'en' ? '.' : ',');
    lines.push([
      row.category,
      row.name,
      row.tags.join(', '),
      row.locations.join(', '),
      row.quantity,
      row.rating,
      row.voltage,
      row.power,
      row.capacity,
      row.curve,
      row.sensitivity,
      row.differentialType,
      row.modules,
      row.manufacturer,
      row.reference,
      row.hasPrice ? decimal(row.price) : '',
      row.hasPrice ? decimal(row.quantity * row.price) : '',
      ...networkCsvValues(row.networkProps)
    ]);
  }
  return '\uFEFF' + lines.map(line => line.map(csvCell).join(';')).join('\r\n');
}

export function buildNetworkCsv(project: Pick<Project, 'nodes' | 'custom'>): string {
  const headers = [t('Tag'), t('Device'), t('Type'), t('Room / location'), ...networkCsvHead()];
  const lines = [headers];
  for (const node of networkNodes(project)) {
    const def = definitionOf(project, node);
    lines.push([node.tag, node.label, catalogName(def), node.props.location ?? '', ...networkCsvValues(node.props)]);
  }
  return '\uFEFF' + lines.map(line => line.map(csvCell).join(';')).join('\r\n');
}
