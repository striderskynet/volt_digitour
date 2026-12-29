import { afterEach, describe, expect, it, vi } from 'vitest';
import { track } from './analytics';

afterEach(() => vi.unstubAllGlobals());

describe('analytics dataLayer helper', () => {
  it('does nothing when there is no browser window', () => {
    expect(() => track('volt_test')).not.toThrow();
  });

  it('pushes the event and defined parameters to dataLayer', () => {
    const dataLayer: unknown[] = [];
    vi.stubGlobal('window', { dataLayer });
    track('volt_component_added', { component_type: 'mcb_1p', method: 'drag', optional: undefined, mounted: true });
    expect(dataLayer).toEqual([
      { event: 'volt_component_added', component_type: 'mcb_1p', method: 'drag', mounted: true }
    ]);
  });

  it('creates dataLayer when the container snippet did not run', () => {
    const fakeWindow: { dataLayer?: unknown[] } = {};
    vi.stubGlobal('window', fakeWindow);
    track('volt_app_ready', { language: 'en' });
    expect(fakeWindow.dataLayer).toEqual([{ event: 'volt_app_ready', language: 'en' }]);
  });

  it('forwards custom events to the direct Google tag for GA4', () => {
    const dataLayer: unknown[] = [];
    const gtag = vi.fn();
    vi.stubGlobal('window', { dataLayer, gtag });
    track('volt_exported', { export_type: 'svg', node_count: 3 });
    expect(gtag).toHaveBeenCalledWith('event', 'volt_exported', { export_type: 'svg', node_count: 3 });
  });
});
