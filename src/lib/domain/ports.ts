import type { CatalogPort, PortKind, PortSide } from '../types';
import { t } from '../i18n.svelte';
import { asString, isRecord } from '../utils';

export const MAX_NODE_PORTS = 48;
const SIDES: PortSide[] = ['top', 'bottom', 'left', 'right'];
const KINDS: PortKind[] = ['ac', 'dc', 'signal', 'audio', 'earth', 'any', 'ethernet', 'wifi', 'fiber'];
const PORT_ID = /^[a-zA-Z0-9_-]{1,40}$/;

/** Validate an optional per-node terminal override. Undefined keeps the catalog ports. */
export function normalizeNodePorts(raw: unknown): CatalogPort[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw) || raw.length > MAX_NODE_PORTS) throw new Error(t('Invalid custom terminals.'));
  const seen = new Set<string>();
  return raw.map(item => {
    if (!isRecord(item) || typeof item.id !== 'string' || !PORT_ID.test(item.id) || seen.has(item.id)) {
      throw new Error(t('Invalid terminal ID.'));
    }
    seen.add(item.id);
    const label = asString(item.labelEn, 50).trim() || asString(item.label, 50).trim() || item.id;
    return {
      id: item.id,
      label,
      labelEs: asString(item.labelEs, 50).trim() || label,
      side: SIDES.includes(item.side as PortSide) ? (item.side as PortSide) : 'top',
      kind: KINDS.includes(item.kind as PortKind) ? (item.kind as PortKind) : 'any'
    };
  });
}

export function nextNodePortId(ports: Pick<CatalogPort, 'id'>[]): string {
  const used = new Set(ports.map(port => port.id));
  let index = ports.length + 1;
  while (used.has(`p${index}`)) index += 1;
  return `p${index}`;
}
