import type { CatalogItem, DiagramNode, NodeProps, Project } from '../types';
import { BUILTIN_BY_ID } from '../data';
import { t } from '../i18n.svelte';
import { clamp, uid } from '../utils';
import { catalogName, localizedDefaults } from './catalog';
import { DEVICE_DEFAULTS, normalizeDeviceProps, normalizePanelLabelProps, supportsQuantity, validateQuantity } from './devices';
import { NETWORK_DEFAULTS, defaultPortCount, normalizeNetworkProps, supportsPortCount, validatePortCount } from './network';

const TAG_PREFIX: Record<string, string> = {
  protection: 'Q',
  panel: 'X',
  sources: 'S',
  solar: 'PV',
  storage: 'BAT',
  sockets: 'PC',
  lighting: 'E',
  home: 'EQ',
  hvac: 'CVC',
  automation: 'K',
  measurement: 'M',
  connections: 'X',
  network: 'NET'
};

const BASE_PROP_KEYS = [
  'rating', 'poles', 'voltage', 'power', 'capacity', 'location', 'notes', 'curve', 'sensitivity',
  'differentialType', 'panelLabel', 'usageIcon', 'text', 'circuit', 'reference', 'manufacturer', 'price'
];

export type NodeOverrides = Partial<Omit<DiagramNode, 'type' | 'props'>> & { props?: NodeProps };

export function blankNodeProps(): NodeProps {
  const props: NodeProps = {};
  for (const key of BASE_PROP_KEYS) props[key] = '';
  return { ...props, ...DEVICE_DEFAULTS, ...NETWORK_DEFAULTS };
}

export function halfModule(value: unknown, min = 0, max = 72, label = 'DIN width'): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max || !Number.isInteger(n * 2)) throw new Error(`${label} ${t('is invalid.')}`);
  return n;
}

export function makeNode(
  project: Pick<Project, 'nodes' | 'custom'>,
  type: string,
  x: number,
  y: number,
  overrides: NodeOverrides = {}
): DiagramNode {
  const def = type === '__note' ? null : (BUILTIN_BY_ID[type] ?? project.custom?.find(item => item.id === type) ?? null);
  if (type !== '__note' && !def) throw new Error(t('Unknown component.'));
  const safeX = clamp(Number.isFinite(x) ? x : 0, -100000, 100000);
  const safeY = clamp(Number.isFinite(y) ? y : 0, -100000, 100000);

  if (type === '__note') {
    return {
      id: overrides.id ?? uid('n'),
      type,
      x: safeX,
      y: safeY,
      label: overrides.label ?? t('New note'),
      tag: '',
      props: { text: overrides.props?.text ?? t('Your note…') },
      modules: 0,
      mount: null,
      width: overrides.width ?? 220,
      height: overrides.height ?? 120
    };
  }

  const definition = def as CatalogItem;
  const modules = halfModule(overrides.modules ?? definition.modules ?? 0, 0, 72, t('DIN width'));
  const count = project.nodes.filter(n => n.type === type).length + 1;
  const prefix = type === 'speaker' ? 'HP' : (TAG_PREFIX[definition.category] ?? 'U');

  let props: NodeProps = {
    ...blankNodeProps(),
    ...localizedDefaults(definition),
    ...overrides.props
  };
  Object.assign(props, normalizePanelLabelProps(props));
  Object.assign(props, normalizeDeviceProps(props, definition.defaults ?? {}));
  Object.assign(props, normalizeNetworkProps(props));
  if (supportsPortCount(definition)) {
    props.portCount = validatePortCount(props.portCount ?? defaultPortCount(definition), definition);
  } else {
    delete props.portCount;
  }
  const quantity = validateQuantity(props.quantity, { type, modules, props }, definition);
  props.quantity = supportsQuantity({ type, modules, props, x: safeX, y: safeY, id: '', label: '', tag: '', mount: null }, definition) ? quantity : 1;

  return {
    id: overrides.id ?? uid('n'),
    type,
    x: safeX,
    y: safeY,
    label: overrides.label ?? catalogName(definition),
    tag: overrides.tag ?? `${prefix}${String(count).padStart(2, '0')}`,
    props,
    modules,
    mount: overrides.mount ?? null
  };
}
