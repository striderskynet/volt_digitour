import { describe, expect, it } from 'vitest';
import {
  effectivePorts,
  isIP,
  isPassive,
  normalizeMac,
  supportsPortCount,
  validateNetworkField,
  validateNetworkLink,
  validatePortCount
} from './network';
import { BUILTIN_CATALOG } from '../data';

const byId = (id: string) => BUILTIN_CATALOG.find(item => item.id === id)!;

describe('network helpers', () => {
  it('validates IPv4, IPv6 and CIDR prefixes', () => {
    expect(isIP('192.168.1.10')).toBe(true);
    expect(isIP('192.168.1.10/24')).toBe(true);
    expect(isIP('192.168.1.300')).toBe(false);
    expect(isIP('2001:db8::10')).toBe(true);
    expect(isIP('2001:db8::10/64')).toBe(true);
    expect(isIP('2001:db8:::1')).toBe(false);
    expect(isIP('192.168.1.10', false)).toBe(true);
    expect(isIP('192.168.1.10/24', false)).toBe(false);
  });

  it('normalises MAC addresses and rejects malformed ones', () => {
    expect(normalizeMac('aa-bb-cc-dd-ee-ff')).toBe('AA:BB:CC:DD:EE:FF');
    expect(normalizeMac('aabb.ccdd.eeff')).toBe('AA:BB:CC:DD:EE:FF');
    expect(normalizeMac('')).toBe('');
    expect(() => normalizeMac('AA:BB:CC')).toThrow();
  });

  it('validates gateway, DNS, VLAN and addressing-mode fields', () => {
    expect(validateNetworkField('gateway', '192.168.1.1')).toBe('192.168.1.1');
    expect(validateNetworkField('dns', '1.1.1.1, 8.8.8.8')).toBe('1.1.1.1, 8.8.8.8');
    expect(validateNetworkField('vlan', '20')).toBe('20');
    expect(() => validateNetworkField('gateway', 'not-an-ip')).toThrow();
    expect(() => validateNetworkField('dns', '1.1.1.1, nope')).toThrow();
    expect(() => validateNetworkField('vlan', '5000')).toThrow();
    expect(() => validateNetworkField('networkMode', 'magic')).toThrow();
  });

  it('expands configurable LAN ports without disturbing fixed ports', () => {
    const sw = byId('ethernet_switch_8');
    expect(supportsPortCount(sw)).toBe(true);
    expect(effectivePorts(sw, { portCount: 8 }).filter(port => port.id.startsWith('lan'))).toHaveLength(8);
    expect(effectivePorts(sw, { portCount: 16 }).filter(port => port.id.startsWith('lan'))).toHaveLength(16);
    expect(effectivePorts(sw, { portCount: 48 }).filter(port => port.id.startsWith('lan'))).toHaveLength(48);
    expect(effectivePorts(sw, { portCount: 8 }).some(port => port.id === 'power')).toBe(true);
  });

  it('creates paired front/rear ports for patch panels', () => {
    const panel = byId('patch_panel');
    const ports = effectivePorts(panel, { portCount: 16 });
    expect(ports.filter(port => port.id.startsWith('back'))).toHaveLength(16);
    expect(ports.filter(port => port.id.startsWith('front'))).toHaveLength(16);
    expect(isPassive(panel)).toBe(true);
    expect(validatePortCount(8, panel)).toBe(8);
    expect(() => validatePortCount(49, panel)).toThrow();
    expect(() => validatePortCount(2.5, panel)).toThrow();
  });

  it('rejects incompatible network links', () => {
    const lan = { id: 'lan', label: 'LAN', labelEs: 'LAN', side: 'left' as const, kind: 'ethernet' as const };
    const ac = { id: 'ac', label: 'AC', labelEs: 'CA', side: 'top' as const, kind: 'ac' as const };
    const wifi = { id: 'wifi', label: 'Wi-Fi', labelEs: 'Wi-Fi', side: 'right' as const, kind: 'wifi' as const };
    expect(() => validateNetworkLink(lan, lan, 'ethernet')).not.toThrow();
    expect(() => validateNetworkLink(lan, ac, 'ethernet')).toThrow();
    expect(() => validateNetworkLink(lan, wifi, 'ethernet')).toThrow();
  });
});
