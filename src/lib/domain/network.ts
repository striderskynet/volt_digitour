import type { CatalogItem, CatalogPort, NodeProps, PortKind } from '../types';
import { BUILTIN_BY_ID } from '../data';
import { t } from '../i18n.svelte';

export const NETWORK_KEYS = [
  'hostname',
  'ip',
  'mac',
  'subnet',
  'gateway',
  'dns',
  'vlan',
  'ssid',
  'linkSpeed',
  'networkMode',
  'networkNotes'
] as const;

export type NetworkKey = (typeof NETWORK_KEYS)[number];

export const NETWORK_DEFAULTS: Record<NetworkKey, string> = {
  hostname: '',
  ip: '',
  mac: '',
  subnet: '',
  gateway: '',
  dns: '',
  vlan: '',
  ssid: '',
  linkSpeed: '',
  networkMode: 'dhcp',
  networkNotes: ''
};

export const MIN_PORT_COUNT = 1;
export const MAX_PORT_COUNT = 48;
export const PORT_COUNT_OPTIONS = [1, 2, 4, 8, 16, 24, 48] as const;

type PortDefinition = string | { id?: string; type?: string };

interface PortConfig {
  count: number;
  ids?: string[];
  paired?: boolean;
  distribution?: boolean;
}

const PORT_CONFIGS: Record<string, PortConfig> = {
  router: { count: 2, ids: ['lan1', 'lan2'] },
  network_switch: { count: 4, ids: ['out', 'cmd', 'com', 'lan4'] },
  ethernet_switch_8: { count: 8, ids: Array.from({ length: 8 }, (_, i) => `lan${i + 1}`) },
  poe_switch_8: { count: 8, ids: Array.from({ length: 8 }, (_, i) => `lan${i + 1}`) },
  network_router: { count: 2, ids: ['lan1', 'lan2'] },
  network_firewall: { count: 1, ids: ['lan'] },
  patch_panel: { count: 4, paired: true },
  network_rack: { count: 1, ids: ['lan'], distribution: true }
};

const PASSIVE_TYPES = new Set(['ethernet_outlet', 'patch_panel', 'network_rack']);

function definitionId(defOrNodeOrId: PortDefinition | CatalogItem | null | undefined): string {
  if (typeof defOrNodeOrId === 'string') return defOrNodeOrId;
  return defOrNodeOrId?.type || defOrNodeOrId?.id || '';
}

function portConfig(defOrNodeOrId: PortDefinition | CatalogItem | null | undefined): PortConfig | null {
  const id = definitionId(defOrNodeOrId);
  return Object.prototype.hasOwnProperty.call(PORT_CONFIGS, id) ? PORT_CONFIGS[id] : null;
}

export function supportsPortCount(defOrNodeOrId: PortDefinition | CatalogItem | null | undefined): boolean {
  return !!portConfig(defOrNodeOrId);
}

export function defaultPortCount(defOrNodeOrId: PortDefinition | CatalogItem | null | undefined): number | undefined {
  return portConfig(defOrNodeOrId)?.count;
}

export function isPassive(defOrNodeOrId: PortDefinition | CatalogItem | null | undefined): boolean {
  return PASSIVE_TYPES.has(definitionId(defOrNodeOrId));
}

export function validatePortCount(value: unknown, defOrNodeOrId: PortDefinition | CatalogItem | null | undefined): number {
  if (value === undefined || value === null) {
    const fallback = defaultPortCount(defOrNodeOrId);
    if (fallback !== undefined) return fallback;
  }
  if (typeof value !== 'number' || !Number.isInteger(value) || value < MIN_PORT_COUNT || value > MAX_PORT_COUNT) {
    throw new Error(t('The port count must be a whole number from 1 to 48.'));
  }
  return value;
}

function variablePortIds(config: PortConfig, count: number): string[] {
  return Array.from({ length: count }, (_, i) => (config.paired ? [`back${i + 1}`, `front${i + 1}`] : [config.ids?.[i] || `lan${i + 1}`])).flat();
}

function port(id: string, label: string, side: CatalogPort['side'], kind: PortKind, labelEs = label): CatalogPort {
  return { id, label, labelEs, side, kind };
}

function clonePort(source: CatalogPort): CatalogPort {
  return { id: source.id, label: source.label, labelEs: source.labelEs || source.label, side: source.side, kind: source.kind };
}

/** The visible ports after applying the configurable LAN/rack count. */
export function effectivePorts(defOrId: CatalogItem | string | null | undefined, props: NodeProps = {}): CatalogPort[] {
  const id = definitionId(defOrId);
  const def = typeof defOrId === 'object' && defOrId ? defOrId : BUILTIN_BY_ID[id];
  const base = Array.isArray(def?.ports) ? def.ports : [];
  const config = portConfig(def);
  if (!config) return base.map(clonePort);
  const count = validatePortCount(props.portCount ?? config.count, def);
  const variable = new Set(variablePortIds(config, MAX_PORT_COUNT));
  const wanted = new Set(variablePortIds(config, count));
  const result = base.filter(p => !variable.has(p.id) || wanted.has(p.id)).map(clonePort);
  const present = new Set(result.map(p => p.id));
  for (let i = 1; i <= count; i++) {
    const ids = config.paired ? [`back${i}`, `front${i}`] : [config.ids?.[i - 1] || `lan${i}`];
    for (const portId of ids) {
      if (present.has(portId)) continue;
      if (config.paired) {
        const rear = portId.startsWith('back');
        result.push(port(portId, `${rear ? 'Rear' : 'Front'} ${i}`, rear ? 'top' : 'bottom', 'ethernet', `${rear ? 'Trasera' : 'Frontal'} ${i}`));
      } else {
        result.push(port(portId, `${config.distribution ? 'Distribution' : 'LAN'} ${i}`, i % 2 ? 'top' : 'bottom', 'ethernet', `${config.distribution ? 'Distribution' : 'LAN'} ${i}`));
      }
      present.add(portId);
    }
  }
  return result;
}

export function countLabel(defOrNodeOrId: PortDefinition | CatalogItem | null | undefined, count: number, lang = 'en'): string | null {
  const id = definitionId(defOrNodeOrId);
  if (!['ethernet_switch_8', 'poe_switch_8'].includes(id)) return null;
  const safeCount = validatePortCount(count, defOrNodeOrId);
  const kind = id === 'poe_switch_8' ? 'PoE' : 'Ethernet';
  return lang === 'es' ? `Interruptor ${kind} de ${safeCount} puertos` : `${safeCount}-port ${kind} switch`;
}

function ipv4(value: string): boolean {
  const parts = value.split('.');
  return parts.length === 4 && parts.every(part => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}

function ipv6(value: string): boolean {
  let s = value;
  if (!s || s.includes(':::')) return false;
  const zoneIndex = s.indexOf('%');
  if (zoneIndex >= 0) {
    if (!/^[A-Za-z0-9_.-]+$/.test(s.slice(zoneIndex + 1))) return false;
    s = s.slice(0, zoneIndex);
  }
  if ((s.startsWith(':') && !s.startsWith('::')) || (s.endsWith(':') && !s.endsWith('::'))) return false;
  if (s.includes('.')) {
    const index = s.lastIndexOf(':');
    if (index < 0 || !ipv4(s.slice(index + 1))) return false;
    s = `${s.slice(0, index + 1)}0:0`;
  }
  if (!/^[0-9a-fA-F:]+$/.test(s)) return false;
  const compressed = s.includes('::');
  if (compressed && s.indexOf('::') !== s.lastIndexOf('::')) return false;
  const groups = s.split(':').filter(Boolean);
  if (!groups.every(part => /^[0-9a-fA-F]{1,4}$/.test(part))) return false;
  return compressed ? groups.length < 8 : groups.length === 8 && !s.startsWith(':') && !s.endsWith(':');
}

export function isIP(value: string, cidr = true): boolean {
  const parts = String(value).trim().split('/');
  if (parts.length > 2 || (parts.length === 2 && !cidr)) return false;
  const version = ipv4(parts[0]) ? 4 : ipv6(parts[0]) ? 6 : 0;
  if (!version) return false;
  return parts.length === 1 || (/^\d{1,3}$/.test(parts[1]) && Number(parts[1]) <= (version === 4 ? 32 : 128));
}

export function normalizeMac(value: string): string {
  const s = String(value || '').trim();
  if (!s) return '';
  const raw = s.replace(/[:.\-]/g, '');
  const validShape =
    /^[0-9a-fA-F]{12}$/.test(s) ||
    /^(?:[0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/.test(s) ||
    /^(?:[0-9a-fA-F]{2}-){5}[0-9a-fA-F]{2}$/.test(s) ||
    /^(?:[0-9a-fA-F]{4}\.){2}[0-9a-fA-F]{4}$/.test(s);
  if (!/^[0-9a-fA-F]{12}$/.test(raw) || !validShape) throw new Error(t('Invalid MAC address. Example: AA:BB:CC:DD:EE:FF.'));
  return raw.toUpperCase().match(/../g)!.join(':');
}

export function validateNetworkField(key: string, value: unknown): string {
  const s = String(value ?? '').trim().slice(0, key === 'networkNotes' ? 4000 : 253);
  if (key === 'mac') return normalizeMac(s);
  if (key === 'ip' && s && !isIP(s)) throw new Error(t('Invalid IP address. Enter an IPv4 or IPv6 address, optionally followed by a CIDR prefix.'));
  if (key === 'gateway' && s && !isIP(s, false)) throw new Error(t('Invalid gateway address.'));
  if (key === 'dns' && s) {
    const servers = s.split(/[,;\s]+/).filter(Boolean);
    if (!servers.length || !servers.every(v => isIP(v, false))) throw new Error(t('Invalid DNS servers. Separate the addresses with a comma.'));
  }
  if (key === 'vlan' && s && (!/^\d{1,4}$/.test(s) || Number(s) < 1 || Number(s) > 4094)) throw new Error(t('The VLAN must be between 1 and 4094.'));
  if (key === 'networkMode' && !['', 'dhcp', 'static'].includes(s)) throw new Error(t('Invalid addressing mode.'));
  return s;
}

export function normalizeNetworkProps(input: Record<string, unknown> = {}): Record<NetworkKey, string> {
  const result = {} as Record<NetworkKey, string>;
  for (const key of NETWORK_KEYS) result[key] = validateNetworkField(key, input[key] ?? NETWORK_DEFAULTS[key]);
  return result;
}

export function validateNetworkLink(from: CatalogPort, to: CatalogPort, kind: string): void {
  if (['ethernet', 'wifi', 'fiber'].includes(kind) && !(from && to && [kind, 'any', 'signal'].includes(from.kind) && [kind, 'any', 'signal'].includes(to.kind))) {
    throw new Error(t('This connection requires two network ports of the matching type.'));
  }
  if (kind === 'audio' && !(from && to && ['audio', 'signal', 'any'].includes(from.kind) && ['audio', 'signal', 'any'].includes(to.kind))) {
    throw new Error(t('An audio connection uses audio or signal ports.'));
  }
  if ([from, to].some(p => p?.kind === 'audio') && !['audio', 'signal'].includes(kind)) {
    throw new Error(t('This port requires an audio or signal connection.'));
  }
}

export function isNetworkNode(
  node: { type?: string; props?: NodeProps } | null | undefined,
  def?: CatalogItem | null
): boolean {
  if (!node || node.type === '__note') return false;
  return !!(def?.network || def?.category === 'network' || node.props?.hostname || node.props?.ip || node.props?.mac);
}
