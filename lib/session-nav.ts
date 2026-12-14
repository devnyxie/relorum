// After signing in or out, everything the client cached belongs to the old
// session: prefetches made while signed out are redirects to /signin, and
// the instance status may still say it needs an owner. A full page load
// starts clean.
export function leaveForSession(path: string) {
  window.location.assign(path);
}
