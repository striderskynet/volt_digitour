import type { Board, DiagramNode, Edge, Project, TemplateId, WireKind } from '../types';
import { getLanguage, t } from '../i18n.svelte';
import { uid } from '../utils';
import { BUILTIN_BY_ID } from '../data';
import { portsOf } from './geometry';
import { makeNode } from './nodes';
import { alignedZone } from './panels';

export const MAIN_BOARD_ID = 'board_main';
export const MAX_BOARDS = 24;

export function emptyProject(name?: string): Project {
  const now = new Date().toISOString();
  return {
    format: 'volt-studio',
    version: 1,
    id: uid('project'),
    name: name || t('My installation'),
    createdAt: now,
    modifiedAt: now,
    board: {
      id: MAIN_BOARD_ID,
      name: t('Main distribution board'),
      rows: 3,
      columns: 18,
      labelHeightMm: 20,
      rowLabels: [t('Home circuits'), t('Rooms & equipment'), t('Generation & spare capacity')]
    },
    additionalBoards: [],
    nodes: [],
    edges: [],
    zones: [],
    custom: [],
    settings: { grid: true, snap: true, wireLabels: true, language: getLanguage(), panelColumns: 2 }
  };
}

export function makeTemplate(id: TemplateId): Project {
  if (id === 'blank') return emptyProject();
  if (id === 'network') return makeNetworkTemplate();
  const names: Record<Exclude<TemplateId, 'blank' | 'network'>, string> = {
    solar: 'Home · solar & battery',
    home: 'Home · essential circuits',
    panel: 'Distribution board · starter project'
  };
  const p = emptyProject(t(names[id as Exclude<TemplateId, 'blank' | 'network'>]));
  const add = (type: string, x: number, y: number, label: string, tag: string, props: Record<string, any> = {}, mount: DiagramNode['mount'] = null) => {
    const n = makeNode(p, type, x, y, { label: t(label), tag, props, mount });
    p.nodes.push(n);
    return n;
  };
  const link = (a: DiagramNode, b: DiagramNode, kind: WireKind = 'ac', fromPort?: string, toPort?: string, route: Edge['route'] = 'auto', offset = 0) => {
    const pa = portsOf(p, a);
    const pb = portsOf(p, b);
    const edge: Edge = {
      id: uid('e'),
      from: { node: a.id, port: fromPort ?? pa.find(q => q.side === 'bottom')?.id ?? pa.at(-1)?.id ?? '' },
      to: { node: b.id, port: toPort ?? pb.find(q => q.side === 'top')?.id ?? pb[0]?.id ?? '' },
      kind,
      label: '',
      section: '',
      cable: '',
      speed: '',
      route,
      offset
    };
    p.edges.push(edge);
    return edge;
  };

  if (id === 'panel') {
    const a = add('rcd_a', 40, 60, 'RCD · row 1', 'ID01', {}, { row: 0, col: 0 });
    const b = add('rcd_a', 40, 280, 'RCD · row 2', 'ID02', {}, { row: 1, col: 0 });
    const labels = ['Lighting', 'Living room sockets', 'Kitchen sockets', 'Equipment', 'Heating', 'Spare'];
    for (let i = 0; i < 6; i++) {
      const n = add('mcb_1p', 300 + (i % 3) * 220, 60 + Math.floor(i / 3) * 220, labels[i], `Q${String(i + 1).padStart(2, '0')}`, {}, { row: i < 3 ? 0 : 1, col: 3 + (i % 3) * 2 });
      link(i < 3 ? a : b, n);
    }
    p.zones.push(alignedZone({ id: uid('z'), x: 0, y: 0, width: 1000, height: 560, label: t('Example layout · ratings to be entered'), color: '#eaf1fb' }));
    return p;
  }

  const grid = add('grid_1p', 60, 20, 'Grid supply', 'S01');
  const main = add('main_breaker', 60, 160, 'Main circuit breaker', 'AG01');
  const rcd = add('rcd_a', 60, 300, 'Home RCD', 'ID01', {}, { row: 0, col: 0 });
  const q1 = add('mcb_1p', 60, 460, 'Socket circuit', 'Q01', { circuit: 'C01', location: t('Living room') }, { row: 0, col: 3 });
  const q2 = add('mcb_1p', 340, 460, 'Lighting circuit', 'Q02', { circuit: 'C02', location: t('Home') }, { row: 0, col: 5 });
  const q3 = add('mcb_1p', 620, 460, 'Equipment circuit', 'Q03', { circuit: 'C03' }, { row: 0, col: 7 });
  const socket = add('socket_2pe', 60, 600, 'Living room sockets', 'PC01', { location: t('Living room') });
  const light = add('ceiling_light', 340, 600, 'Home lighting', 'E01', { location: t('Home') });
  const ev = add('ev_wallbox', 620, 600, 'EV charging station', 'VE01', { location: t('Garage') });
  link(grid, main);
  link(main, rcd);
  link(rcd, q1);
  link(rcd, q2);
  link(rcd, q3);
  link(q1, socket);
  link(q2, light);
  link(q3, ev);

  if (id === 'solar') {
    const pv = add('pv_array', 340, 20, 'Solar panels', 'PV01', { location: t('Roof') });
    const inv = add('hybrid_inverter', 340, 160, 'Hybrid inverter', 'OND01');
    const bat = add('battery_lv', 620, 160, 'Battery storage', 'BAT01', { location: t('Utility room') });
    const qi = add('mcb_2p', 340, 300, 'Generation protection', 'QPV01', {}, { row: 2, col: 0 });
    link(pv, inv, 'dcplus', 'plus', 'pv', 'vertical', 40);
    link(bat, inv, 'dcplus', 'plus', 'bat', 'vertical', -80);
    link(inv, qi, 'ac', 'ac', 'in');
    link(qi, rcd, 'ac', 'out', 'in', 'horizontal');
  }

  p.zones.push(alignedZone({ id: uid('z'), x: 15, y: -25, width: 270, height: 440, label: t('GRID & DISTRIBUTION'), color: '#eaf1fb' }));
  if (id === 'solar') p.zones.push(alignedZone({ id: uid('z'), x: 300, y: -25, width: 540, height: 440, label: t('GENERATION & STORAGE'), color: '#eaf5f1' }));
  p.zones.push(alignedZone({ id: uid('z'), x: 15, y: 430, width: 825, height: 310, label: t('HOME CIRCUITS'), color: '#f0eef8' }));
  return p;
}

function makeNetworkTemplate(): Project {
  const p = emptyProject(t('Home · Ethernet & Wi-Fi'));
  const add = (type: string, x: number, y: number, label: string, tag: string, host: string, ip: number) => {
    const n = makeNode(p, type, x, y, {
      label: t(label),
      tag,
      props: {
        hostname: host,
        ip: `192.168.10.${ip}`,
        mac: `02:00:00:10:00:${ip.toString(16).padStart(2, '0').toUpperCase()}`,
        subnet: '255.255.255.0',
        gateway: '192.168.10.1',
        dns: '192.168.10.1',
        networkMode: 'static',
        linkSpeed: '1 Gbit/s',
        ssid: type.includes('wifi') ? 'Home-demo' : ''
      }
    });
    p.nodes.push(n);
    return n;
  };
  const box = add('router', 20, 40, 'Internet gateway', 'GW01', 'home-gateway', 1);
  const sw = add('ethernet_switch_8', 260, 40, 'Main switch', 'SW01', 'main-switch', 2);
  const nas = add('nas', 500, 40, 'Home NAS', 'NAS01', 'home-nas', 10);
  const server = add('network_server', 740, 40, 'Local server', 'SRV01', 'local-server', 11);
  const pc = add('desktop_pc', 20, 280, 'Office PC', 'PC01', 'office-pc', 20);
  const ap = add('wifi_access_point', 260, 280, 'Wi-Fi access point', 'AP01', 'home-wifi', 3);
  const printer = add('network_printer', 500, 280, 'Network printer', 'PRN01', 'printer', 30);
  const tv = add('smart_tv', 740, 280, 'Living room TV', 'TV01', 'living-room-tv', 40);
  const laptop = add('laptop', 20, 520, 'Laptop', 'PC02', 'laptop', 21);
  const printer3d = add('printer_3d', 260, 520, '3D printer', '3D01', 'printer-3d', 31);
  const camera = add('ip_camera', 500, 520, 'IP camera', 'CAM01', 'ip-camera', 50);

  const link = (a: DiagramNode, apId: string, b: DiagramNode, bpId: string, kind: WireKind) => {
    p.edges.push({
      id: uid('e'),
      from: { node: a.id, port: apId },
      to: { node: b.id, port: bpId },
      kind,
      label: '',
      section: '',
      cable: kind === 'ethernet' ? 'Cat 6' : '',
      speed: kind === 'ethernet' ? '1 Gbit/s' : '',
      route: 'auto',
      offset: 0
    });
  };
  link(box, 'lan1', sw, 'lan1', 'ethernet');
  for (const [index, node] of ([[2, nas], [3, server], [4, pc], [5, ap], [6, printer], [7, tv]] as [number, DiagramNode][])) {
    link(sw, `lan${index}`, node, 'lan', 'ethernet');
  }
  for (const node of [laptop, printer3d, camera]) {
    node.props.ssid = 'Home-demo';
    node.props.linkSpeed = '';
    link(ap, 'wifi', node, 'wifi', 'wifi');
  }
  p.zones = [
    alignedZone({ id: uid('z'), x: -10, y: -10, width: 1000, height: 225, label: t('INTERNET ACCESS & INFRASTRUCTURE'), color: '#e8f3f3' }),
    alignedZone({ id: uid('z'), x: -10, y: 245, width: 1000, height: 455, label: t('HOME EQUIPMENT'), color: '#eef0fa' })
  ];
  return p;
}

export const TEMPLATES: { id: TemplateId; title: string; description: string; icon: string }[] = [
  { id: 'blank', title: 'Blank project', description: 'Build your installation from scratch.', icon: 'plus' },
  { id: 'solar', title: 'Home & solar', description: 'Grid, circuits, panels and battery.', icon: 'solar' },
  { id: 'home', title: 'Home', description: 'Distribution, sockets and lighting.', icon: 'home' },
  { id: 'panel', title: 'Electrical panel', description: 'Two circuit rows to customise.', icon: 'table' },
  { id: 'network', title: 'Home & network', description: 'Gateway, switch, NAS, Wi-Fi and connected devices.', icon: 'network' }
];
