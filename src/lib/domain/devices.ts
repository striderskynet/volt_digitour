import type { CatalogItem, DiagramNode, NodeProps, PanelLabelMode } from '../types';
import { t } from '../i18n.svelte';
import { asString } from '../utils';
import { isNetworkNode } from './network';

export const DEVICE_FACES = ['', 'breaker', 'rcd', 'meter', 'contactor', 'rotary', 'surge', 'blank', 'socket', 'service_breaker'] as const;
export const SELECTOR_POSITIONS = ['', 'off', 'auto', 'on'] as const;
export const SELECTIVITY_VALUES = ['', 'S'] as const;
export const DIFFERENTIAL_TYPES = ['', 'AC', 'A', 'F', 'B', 'B+'] as const;
export const PANEL_LABEL_MODES: PanelLabelMode[] = ['auto', 'custom', 'none'];
export const MAX_PANEL_ICONS = 4;

export const DEVICE_DEFAULTS: Record<string, string> = {
  deviceFace: '',
  selectorPosition: '',
  meterValue: '',
  meterUnit: '',
  selectivity: '',
  ratingRange: ''
};

export const DEVICE_KEYS = Object.keys(DEVICE_DEFAULTS);

/** Label-strip icons, ordered as they appear in the inspector. */
export const LABEL_ICONS: [string, string][] = [
  ['', 'Automatic'],
  ['socket', 'Sockets'],
  ['light', 'Lighting'],
  ['oven', 'Oven'],
  ['cooktop', 'Electric hob'],
  ['dishwasher', 'Dishwasher'],
  ['washer', 'Washing machine'],
  ['dryer', 'Tumble dryer'],
  ['vmc', 'Mechanical ventilation'],
  ['hood', 'Extractor hood'],
  ['pellet_stove', 'Pellet stove'],
  ['wood_stove', 'Wood-burning stove'],
  ['speaker', 'Loudspeakers'],
  ['fridge', 'Refrigerator'],
  ['heater', 'Heating'],
  ['water', 'Water heater'],
  ['fan', 'Ventilation'],
  ['pump', 'Pump'],
  ['shutter', 'Roller shutters'],
  ['ev', 'EV charging'],
  ['solar', 'Solar'],
  ['inverter', 'Inverter'],
  ['battery', 'Battery'],
  ['network', 'Computer network'],
  ['wifi', 'Wi-Fi'],
  ['pc', 'Computer'],
  ['tv', 'Television'],
  ['printer', 'Printer'],
  ['printer3d', '3D printer'],
  ['home', 'Home / general'],
  ['appliance', 'Other appliance'],
  ['rcd', 'Residual-current protection'],
  ['surge', 'Surge protector'],
  ['meter', 'Measurement / meter'],
  ['timer', 'Clock / timer'],
  ['contactor', 'Contactor'],
  ['sensor', 'Sensor'],
  ['door', 'Door / gate'],
  ['box', 'Other circuit']
];

const LABEL_ICON_IDS = new Set(LABEL_ICONS.map(([id]) => id));

export function deviceFace(node: DiagramNode, def: CatalogItem | null): string {
  if (node.props?.deviceFace) return node.props.deviceFace;
  if (def?.defaults?.deviceFace) return def.defaults.deviceFace;
  if (node.type === 'spare_module') return 'blank';
  if (node.type === 'pv_disconnect') return 'rotary';
  return ({ meter: 'meter', contactor: 'contactor', surge: 'surge', socket: 'socket', rcd: 'rcd' } as Record<string, string>)[def?.icon || ''] || 'breaker';
}

export function differentialType(node: DiagramNode, def?: CatalogItem | null): string {
  return node.props?.differentialType ?? def?.defaults?.differentialType ?? '';
}

export function normalizeDeviceProps(input: NodeProps = {}, defaults: NodeProps = {}): Record<string, string> {
  const limits: Record<string, number> = { meterValue: 40, meterUnit: 16, ratingRange: 60 };
  const choices: Record<string, readonly string[]> = {
    deviceFace: DEVICE_FACES,
    selectorPosition: SELECTOR_POSITIONS,
    selectivity: SELECTIVITY_VALUES
  };
  const names: Record<string, string> = {
    deviceFace: 'Front face',
    selectorPosition: 'Selector position',
    meterValue: 'Display reading',
    meterUnit: 'Unit',
    selectivity: 'Selectivity',
    ratingRange: 'Adjustment range'
  };
  const out: Record<string, string> = {};
  for (const key of DEVICE_KEYS) {
    const value = Object.prototype.hasOwnProperty.call(input, key) ? input[key] : (defaults[key] ?? DEVICE_DEFAULTS[key]);
    if (
      typeof value !== 'string' ||
      (choices[key] && !choices[key].includes(value)) ||
      (limits[key] && value.length > limits[key])
    ) {
      throw new Error(t('Invalid “{field}” field.', { field: t(names[key] || key) }));
    }
    out[key] = value;
  }
  return out;
}

export function normalizePanelLabelProps(input: NodeProps = {}): { panelLabelMode: PanelLabelMode; panelHeading: string; panelIcons: string[] } {
  const proposed = input.panelLabelMode ?? (input.panelIcons !== undefined || input.panelLabels !== undefined ? 'custom' : 'auto');
  if (!PANEL_LABEL_MODES.includes(proposed as PanelLabelMode)) throw new Error(t('Invalid label display mode.'));
  const source = input.panelIcons === undefined ? [] : input.panelIcons;
  if (!Array.isArray(source) || source.length > MAX_PANEL_ICONS || source.some(icon => typeof icon !== 'string' || (icon !== 'auto' && !LABEL_ICON_IDS.has(icon)))) {
    throw new Error(t('Invalid icon selection.'));
  }
  if (input.panelHeading !== undefined && (typeof input.panelHeading !== 'string' || input.panelHeading.length > 4096)) {
    throw new Error(t('Invalid identification text.'));
  }
  return {
    panelLabelMode: proposed as PanelLabelMode,
    panelHeading: input.panelHeading ?? '',
    panelIcons: [...source]
  };
}

export function supportsQuantity(node: DiagramNode, def: CatalogItem | null): boolean {
  if (node.type === '__note' || !def || node.modules) return false;
  if ((node.props?.deviceFace || def.defaults?.deviceFace) === 'service_breaker') return false;
  return (
    ['sockets', 'lighting', 'solar', 'storage'].includes(def.category) ||
    ['rolling_shutter', 'radiator', 'speaker'].includes(def.id) ||
    (def.category === 'custom' && ['socket', 'plug', 'light', 'led', 'emergency', 'solar', 'inverter', 'battery', 'speaker'].includes(def.icon))
  );
}

export function quantityOf(node: DiagramNode): number {
  return typeof node.props?.quantity === 'number' ? node.props.quantity : 1;
}

export function validateQuantity(
  value: unknown,
  node: Pick<DiagramNode, 'type' | 'modules'> & { props?: NodeProps },
  def: CatalogItem | null
): number {
  const count = value === undefined ? 1 : Number(value);
  if (!Number.isInteger(count) || count < 1 || count > 999) throw new Error(t('Invalid quantity.'));
  const completeNode = { type: node.type, modules: node.modules, props: node.props } as DiagramNode;
  if (count > 1 && (node.props?.deviceFace || def?.defaults?.deviceFace) === 'service_breaker') {
    throw new Error(t('This service breaker enclosure can only represent one device.'));
  }
  if (count > 1 && !supportsQuantity(completeNode, def)) {
    throw new Error(
      t('Grouping is available for sockets, lighting, roller shutters, radiators, speakers, solar equipment and batteries outside the distribution board.')
    );
  }
  return count;
}

const LABEL_ICON_KEYWORDS: [string, string][] = [
  ['socket', 'socket'],
  ['outlet', 'socket'],
  ['toma', 'socket'],
  ['enchufe', 'socket'],
  ['light', 'light'],
  ['luz', 'light'],
  ['iluminaci', 'light'],
  ['oven', 'oven'],
  ['horno', 'oven'],
  ['cooktop', 'cooktop'],
  ['hob', 'cooktop'],
  ['placa', 'cooktop'],
  ['dishwasher', 'dishwasher'],
  ['lavavajillas', 'dishwasher'],
  ['washer', 'washer'],
  ['lavadora', 'washer'],
  ['dryer', 'dryer'],
  ['secadora', 'dryer'],
  ['ventilation', 'vmc'],
  ['hood', 'hood'],
  ['extractor', 'hood'],
  ['campana', 'hood'],
  ['pellet', 'pellet_stove'],
  ['granulado', 'pellet_stove'],
  ['wood', 'wood_stove'],
  ['leña', 'wood_stove'],
  ['speaker', 'speaker'],
  ['altavoz', 'speaker'],
  ['fridge', 'fridge'],
  ['refrigerator', 'fridge'],
  ['nevera', 'fridge'],
  ['frigorífico', 'fridge'],
  ['heater', 'heater'],
  ['heating', 'heater'],
  ['calefacci', 'heater'],
  ['water heater', 'water'],
  ['agua caliente', 'water'],
  ['water', 'water'],
  ['fan', 'fan'],
  ['ventilador', 'fan'],
  ['pump', 'pump'],
  ['bomba', 'pump'],
  ['shutter', 'shutter'],
  ['persiana', 'shutter'],
  ['ev ', 'ev'],
  ['ev charging', 'ev'],
  ['charging', 'ev'],
  ['recarga', 'ev'],
  ['wallbox', 'ev'],
  ['solar', 'solar'],
  ['panel solar', 'solar'],
  ['placa solar', 'solar'],
  ['inverter', 'inverter'],
  ['inversor', 'inverter'],
  ['ondulador', 'inverter'],
  ['battery', 'battery'],
  ['batería', 'battery'],
  ['bateria', 'battery'],
  ['network', 'network'],
  ['red ', 'network'],
  ['wifi', 'wifi'],
  ['wi-fi', 'wifi'],
  ['pc ', 'pc'],
  ['computer', 'pc'],
  ['ordenador', 'pc'],
  ['laptop', 'pc'],
  ['portátil', 'pc'],
  ['tv ', 'tv'],
  ['television', 'tv'],
  ['televisión', 'tv'],
  ['televisor', 'tv'],
  ['3d printer', 'printer3d'],
  ['impresora 3d', 'printer3d'],
  ['printer', 'printer'],
  ['impresora', 'printer'],
  ['house', 'home'],
  ['hogar', 'home'],
  ['casa', 'home'],
  ['home', 'home']
];

export function guessUsageIcon(node: DiagramNode, def?: CatalogItem | null): string {
  const haystack = `${node.label ?? ''} ${node.props?.location ?? ''}`.toLowerCase();
  for (const [keyword, icon] of LABEL_ICON_KEYWORDS) {
    if (haystack.includes(keyword)) return icon;
  }
  if (def?.icon && LABEL_ICON_IDS.has(def.icon)) return def.icon;
  return 'home';
}

export interface PanelCaption {
  text: string;
  icons: { id: string; label: string }[];
}

/** Resolve the caption shown above a modular device on its DIN rail. */
export function panelCaption(node: DiagramNode, def: CatalogItem | null): PanelCaption {
  const mode = node.props?.panelLabelMode ?? 'auto';
  if (mode === 'none') return { text: '', icons: [] };
  if (mode === 'custom') {
    const heading = asString(node.props?.panelHeading, 4096).trim();
    const icons: { id: string; label: string }[] = [];
    for (const raw of (node.props?.panelIcons ?? []).slice(0, MAX_PANEL_ICONS)) {
      const id = raw === 'auto' || !raw ? (raw === 'auto' ? guessUsageIcon(node, def) : '') : raw;
      if (id && LABEL_ICON_IDS.has(id) && !icons.some(icon => icon.id === id)) {
        icons.push({ id, label: t(LABEL_ICONS.find(([iconId]) => iconId === id)?.[1] ?? '') });
      }
    }
    return { text: heading, icons };
  }
  const text = node.props?.circuit ? `${node.props.circuit} · ${node.label}` : node.label;
  const iconId = guessUsageIcon(node, def);
  return { text, icons: iconId ? [{ id: iconId, label: '' }] : [] };
}

export function isNetworkDevice(node: DiagramNode, def: CatalogItem | null): boolean {
  return isNetworkNode(node, def);
}
