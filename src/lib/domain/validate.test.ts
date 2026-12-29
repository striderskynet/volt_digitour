import { describe, expect, it } from 'vitest';
import { validateProject } from './validate';
import { makeTemplate } from './templates';
import { makeNode } from './nodes';
import type { Project } from '../types';

const roundTrip = (project: Project): Project => JSON.parse(JSON.stringify(project)) as Project;

describe('project validation', () => {
  it('round-trips every starter template', () => {
    for (const id of ['blank', 'solar', 'home', 'panel', 'network'] as const) {
      const template = makeTemplate(id);
      const valid = validateProject(roundTrip(template));
      expect(valid.nodes).toHaveLength(template.nodes.length);
      expect(valid.edges).toHaveLength(template.edges.length);
      expect(valid.zones).toHaveLength(template.zones.length);
      expect(valid.board).toEqual(template.board);
      expect(validateProject(roundTrip(valid))).toEqual(valid);
    }
  });

  it('rejects unknown formats, versions and malformed collections', () => {
    expect(() => validateProject(null)).toThrow();
    expect(() => validateProject({ format: 'other', version: 1 })).toThrow();
    expect(() => validateProject({ ...roundTrip(makeTemplate('blank')), version: 2 })).toThrow();
    expect(() => validateProject({ ...roundTrip(makeTemplate('blank')), nodes: 'nope' })).toThrow();
    expect(() => validateProject({ ...roundTrip(makeTemplate('blank')), edges: null })).toThrow();
  });

  it('rejects duplicate ids, dangling references and overlapping DIN slots', () => {
    const base = makeTemplate('home');
    const duplicate = roundTrip(base);
    duplicate.nodes.push({ ...duplicate.nodes[0] });
    expect(() => validateProject(duplicate)).toThrow();

    const dangling = roundTrip(base);
    dangling.edges[0].to.port = 'no-such-port';
    expect(() => validateProject(dangling)).toThrow();

    const overlap = roundTrip(base);
    const q2 = overlap.nodes.find(node => node.tag === 'Q02')!;
    q2.mount = { row: 0, col: 3 };
    expect(() => validateProject(overlap)).toThrow();
  });

  it('sanitises unknown props and invalid network values', () => {
    const raw = roundTrip(makeTemplate('home')) as Project & { nodes: any[]; settings: any };
    raw.nodes[0].props.unknownThing = 'drop me';
    raw.nodes[0].props.notes = 'x'.repeat(9000);
    raw.settings.language = 'de';
    const valid = validateProject(raw);
    expect(valid.nodes[0].props.unknownThing).toBeUndefined();
    expect(valid.nodes[0].props.notes?.length ?? 0).toBeLessThanOrEqual(6000);
    expect(valid.settings.language).toBe('en');
    const badIp = roundTrip(makeTemplate('home'));
    badIp.nodes[0].props.ip = '999.1.1.1';
    expect(() => validateProject(badIp)).toThrow();
  });

  it('preserves custom components, their ports and mounted devices', () => {
    const draft = makeTemplate('blank') as Project;
    draft.custom = [
      {
        id: 'custom_charger',
        name: 'Chargeur maison',
        nameEs: 'Cargador doméstico',
        category: 'custom',
        icon: 'inverter',
        description: 'Test',
        descriptionEs: 'Prueba',
        modules: 2,
        ports: [
          { id: 'in', label: 'Input', labelEs: 'Entrada', side: 'top', kind: 'any' },
          { id: 'out', label: 'Output', labelEs: 'Salida', side: 'bottom', kind: 'any' }
        ],
        defaults: { quantity: 1, rating: '', voltage: '' }
      }
    ];
    const node = makeNode(draft, 'custom_charger', 120, 80, { mount: { row: 0, col: 2 } });
    draft.nodes.push(node);
    const valid = validateProject(roundTrip(draft));
    expect(valid.custom).toHaveLength(1);
    expect(valid.custom[0].ports?.map(port => port.id)).toEqual(['in', 'out']);
    expect(valid.nodes[0].mount).toEqual({ row: 0, col: 2 });
    expect(valid.nodes[0].type).toBe('custom_charger');
  });

  it('rejects custom components that shadow built-ins or contain invalid ports', () => {
    const draft = roundTrip(makeTemplate('blank')) as Project;
    draft.custom = [
      {
        id: 'mcb_1p',
        name: 'Shadow',
        category: 'custom',
        icon: 'box',
        description: '',
        modules: 0,
        ports: [{ id: 'in', label: 'In', labelEs: 'Entrada', side: 'top', kind: 'any' }],
        defaults: {}
      }
    ];
    expect(() => validateProject(draft)).toThrow();

    const draft2 = roundTrip(makeTemplate('blank')) as Project;
    draft2.custom = [
      {
        id: 'custom_bad',
        name: 'Bad',
        category: 'custom',
        icon: 'box',
        description: '',
        modules: 0,
        ports: [
          { id: 'same', label: 'One', labelEs: 'Uno', side: 'top', kind: 'any' },
          { id: 'same', label: 'Two', labelEs: 'Dos', side: 'bottom', kind: 'any' }
        ],
        defaults: {}
      }
    ];
    expect(() => validateProject(draft2)).toThrow();
  });
});
