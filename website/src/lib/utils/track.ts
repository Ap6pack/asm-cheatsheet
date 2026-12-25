/**
 * Send a custom event to the analytics provider, if one is loaded.
 *
 * A no-op when analytics is disabled (no provider env vars), during server
 * rendering, or when a blocker stops the script, so callers never need to
 * guard. Umami records these with no setup. Plausible counts them only once a
 * goal with the same name exists in the site's settings (Goals → Add goal →
 * Custom event).
 */
type EventProps = Record<string, string | number | boolean>;

type PlausibleFn = (event: string, options?: { props?: EventProps }) => void;
type UmamiTracker = { track: (event: string, data?: EventProps) => void };

export type AnalyticsEvent =
  | "Lab Completed"
  | "Quiz Submitted"
  | "Code Copied"
  | "Result Shared"
  | "Game Level Completed"
  | "Teams Contact Clicked";

export function track(event: AnalyticsEvent, props?: EventProps): void {
  if (typeof window === "undefined") return;
  const w = window as unknown as { plausible?: PlausibleFn; umami?: UmamiTracker };
  try {
    if (w.plausible) w.plausible(event, props ? { props } : undefined);
    else if (w.umami) w.umami.track(event, props);
  } catch {
    // Analytics must never break the page.
  }
}
