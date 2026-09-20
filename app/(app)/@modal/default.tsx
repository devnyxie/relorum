// Required by Next.js for the @modal parallel-route slot: every page under
// app/(app) that isn't intercepted (i.e. every page except the sheet's own
// /items/[id]) has no match for this slot, so it renders nothing instead
// of 404ing.
export default function Default() {
  return null;
}
