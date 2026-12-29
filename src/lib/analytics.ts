type AnalyticsValue = string | number | boolean | undefined;

/**
 * Push an app event to the Google Tag Manager dataLayer.
 * Keep parameters non-personal: counts, modes, identifiers and feature flags only.
 */
export function track(event: string, params: Record<string, AnalyticsValue> = {}): void {
  if (typeof window === 'undefined') return;
  const w = window as Window & { dataLayer?: unknown[] };
  w.dataLayer = w.dataLayer || [];
  const payload: Record<string, unknown> = { event };
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) payload[key] = value;
  }
  w.dataLayer.push(payload);
}
