const POLL_MS = 1000;
const MAX_FAILURES = 5;

interface Run {
  id: string;
  status: "running" | "succeeded" | "failed";
}

// Polls a server-side background run until it ends. Resolves with the
// finished run, or null if the server stayed unreachable.
export async function followRun<R extends Run>(
  run: R,
  fetchRun: (id: string) => Promise<R>,
  onProgress?: (run: R) => void,
): Promise<R | null> {
  let failures = 0;
  while (run.status === "running") {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    try {
      run = await fetchRun(run.id);
      failures = 0;
      onProgress?.(run);
    } catch {
      // A blip shouldn't end the run's toast; a server that stays down should.
      if (++failures >= MAX_FAILURES) return null;
    }
  }
  return run;
}
