/**
 * Decide whether posthog.reset() should run for the current auth state.
 * Anonymous visitors must keep a stable distinct ID across loads.
 * Reset only after a previously identified user signs out.
 */
export function shouldResetPosthogIdentity(opts: {
  authLoading: boolean;
  userPresent: boolean;
  wasIdentified: boolean;
}): boolean {
  if (opts.authLoading) return false;
  if (opts.userPresent) return false;
  return opts.wasIdentified;
}
