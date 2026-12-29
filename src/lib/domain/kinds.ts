import type { WireKind } from '../types';
import { t } from '../i18n.svelte';

export interface KindInfo {
  name: string;
  short: string;
  color: string;
}

export const KINDS: Record<WireKind, KindInfo> = {
  ac: { name: 'Alternating current (AC) / circuit', short: 'AC', color: '#64748b' },
  phase: { name: 'Live (L)', short: 'L', color: '#a15c38' },
  neutral: { name: 'Neutral (N)', short: 'N', color: '#2478d3' },
  earth: { name: 'Protective earth (PE)', short: 'PE', color: '#398850' },
  dcplus: { name: 'Direct current (+)', short: 'DC +', color: '#d64c51' },
  dcminus: { name: 'Direct current (−)', short: 'DC −', color: '#343e4c' },
  signal: { name: 'Control / data', short: 'SIG', color: '#8b61ba' },
  audio: { name: 'Audio / loudspeaker signal', short: 'AUDIO', color: '#a2548c' },
  ethernet: { name: 'Ethernet / RJ45', short: 'LAN', color: '#087f8c' },
  wifi: { name: 'Wi-Fi', short: 'Wi-Fi', color: '#8b5fc3' },
  fiber: { name: 'Fiber optic', short: 'FIBER', color: '#be7c19' }
};

export const NETWORK_WIRE_KINDS: readonly WireKind[] = ['ethernet', 'wifi', 'fiber'];

export function isWireKind(value: unknown): value is WireKind {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(KINDS, value);
}

export function wireKindLabel(kind: WireKind): string {
  return t(KINDS[kind].name);
}

export function wireKindOptions() {
  return (Object.keys(KINDS) as WireKind[]).map(value => ({ value, label: wireKindLabel(value) }));
}
