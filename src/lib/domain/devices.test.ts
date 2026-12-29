import { describe, expect, it } from 'vitest';
import { makeTemplate } from './templates';
import { definitionOf } from './catalog';
import { deviceFace, guessUsageIcon, normalizeDeviceProps, normalizePanelLabelProps, panelCaption, supportsQuantity, validateQuantity } from './devices';
import type { DiagramNode } from '../types';

describe('device helpers', () => {
  it('allows grouping only for eligible off-rail loads', () => {
    const project = makeTemplate('home');
    const socket = project.nodes.find(node => node.type === 'socket_2pe')!;
    const breaker = project.nodes.find(node => node.type === 'mcb_1p')!;
    expect(supportsQuantity(socket, definitionOf(project, socket))).toBe(true);
    expect(supportsQuantity(breaker, definitionOf(project, breaker))).toBe(false);
    expect(validateQuantity(4, socket, definitionOf(project, socket))).toBe(4);
    expect(() => validateQuantity(2, breaker, definitionOf(project, breaker))).toThrow();
    expect(() => validateQuantity(0, socket, definitionOf(project, socket))).toThrow();
    expect(() => validateQuantity(2.5, socket, definitionOf(project, socket))).toThrow();
  });

  it('infers device faces and validates appearance overrides', () => {
    const project = makeTemplate('home');
    const rcd = project.nodes.find(node => node.type === 'rcd_a')!;
    const breaker = project.nodes.find(node => node.type === 'mcb_1p')!;
    expect(deviceFace(rcd, definitionOf(project, rcd))).toBe('rcd');
    expect(deviceFace(breaker, definitionOf(project, breaker))).toBe('breaker');
    expect(normalizeDeviceProps({ deviceFace: 'meter', meterValue: '12.4', meterUnit: 'kWh' })).toMatchObject({
      deviceFace: 'meter',
      meterValue: '12.4',
      meterUnit: 'kWh'
    });
    expect(() => normalizeDeviceProps({ deviceFace: 'spaceship' })).toThrow();
    expect(() => normalizeDeviceProps({ selectorPosition: 'maybe' })).toThrow();
  });

  it('resolves automatic, custom and hidden panel captions', () => {
    const project = makeTemplate('home');
    const breaker = project.nodes.find(node => node.type === 'mcb_1p' && node.tag === 'Q02')!;
    const def = definitionOf(project, breaker);
    expect(panelCaption(breaker, def).text).toBe(`C02 · ${breaker.label}`);
    expect(panelCaption(breaker, def).icons[0]?.id).toBe('light');
    const custom: DiagramNode = { ...breaker, props: { ...breaker.props, panelLabelMode: 'custom', panelHeading: 'Living room lighting', panelIcons: ['socket', 'auto'] } };
    expect(panelCaption(custom, def)).toMatchObject({ text: 'Living room lighting' });
    expect(panelCaption(custom, def).icons.map(icon => icon.id)).toEqual(['socket', 'light']);
    const hidden: DiagramNode = { ...breaker, props: { ...breaker.props, panelLabelMode: 'none' } };
    expect(panelCaption(hidden, def)).toEqual({ text: '', icons: [] });
  });

  it('sanitises label settings and guesses circuit icons from labels', () => {
    expect(normalizePanelLabelProps({ panelLabelMode: 'auto' })).toEqual({ panelLabelMode: 'auto', panelHeading: '', panelIcons: [] });
    expect(normalizePanelLabelProps({ panelIcons: ['socket', 'auto'] })).toMatchObject({ panelLabelMode: 'custom', panelIcons: ['socket', 'auto'] });
    expect(() => normalizePanelLabelProps({ panelLabelMode: 'weird' as never })).toThrow();
    expect(() => normalizePanelLabelProps({ panelIcons: ['not-an-icon'] })).toThrow();
    expect(() => normalizePanelLabelProps({ panelHeading: 'x'.repeat(4097) })).toThrow();
    const project = makeTemplate('home');
    expect(guessUsageIcon(project.nodes.find(node => node.type === 'socket_2pe')!, null)).toBe('socket');
    expect(guessUsageIcon(project.nodes.find(node => node.type === 'ev_wallbox')!, null)).toBe('ev');
  });
});
