type AnalyticsValue = string | number | boolean | undefined;
type Gtag = (command: string, ...args: unknown[]) => void;

/**
 * Push an app event to the Google Tag Manager dataLayer.
 * Keep parameters non-personal: counts, modes, identifiers and feature flags only.
 */
export function track(event: string, params: Record<string, AnalyticsValue> = {}): void {
  if (typeof window === 'undefined') return;
  const w = window as Window & { dataLayer?: unknown[]; gtag?: Gtag };
  w.dataLayer = w.dataLayer || [];
  const payload: Record<string, unknown> = { event };
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) payload[key] = value;
  }
  w.dataLayer.push(payload);
  // GTM receives every event above. The direct Google tag is used only for GA4 custom events;
  // its config sets send_page_view: false so the GTM Google tag remains the single page_view source.
  if (typeof w.gtag === 'function') {
    const eventParams = Object.fromEntries(Object.entries(payload).filter(([key]) => key !== 'event'));
    w.gtag('event', event, eventParams);
  }
}
