import { describe, expect, it } from "vitest";
import { createSaveQueue } from "./save";

function deferred() {
  let resolve!: (ok: boolean) => void;
  const promise = new Promise<boolean>((r) => (resolve = r));
  return { promise, resolve };
}

describe("createSaveQueue", () => {
  it("never runs two saves at once and skips superseded values", async () => {
    const calls: string[] = [];
    const gates: ReturnType<typeof deferred>[] = [];
    const queue = createSaveQueue<string>((value) => {
      calls.push(value);
      const gate = deferred();
      gates.push(gate);
      return gate.promise;
    });

    const first = queue.push("a");
    queue.push("ab");
    const last = queue.push("abc");
    expect(calls).toEqual(["a"]);
    expect(queue.isBusy()).toBe(true);

    gates[0].resolve(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toEqual(["a", "abc"]);

    gates[1].resolve(true);
    expect(await first).toBe(true);
    expect(await last).toBe(true);
    expect(queue.isBusy()).toBe(false);
  });

  it("reports the latest save's outcome", async () => {
    const queue = createSaveQueue<number>(async (value) => value > 0);
    expect(await queue.push(-1)).toBe(false);
    expect(await queue.push(1)).toBe(true);
  });
});
