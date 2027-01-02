import { afterEach, describe, expect, it, vi } from "vitest";
import { generate } from "../ai/providers/replicate.js";

const answer = (body) => ({ ok: true, json: async () => body });

describe("canceling a Replicate run", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const start = () => {
    vi.useFakeTimers();
    const fetch = vi.fn(async (url, init) => answer(
      init?.method === "POST" ? { urls: { get: "https://api.replicate.com/v1/predictions/abc" } } : { status: "processing" },
    ));
    vi.stubGlobal("fetch", fetch);
    const controller = new AbortController();
    const run = generate({ prompt: "p", apiKey: "k", signal: controller.signal });
    const ended = run.then(() => "finished", error => error.name);
    return { controller, ended, fetch };
  };

  it("stops at once in the middle of a wait, with no more requests", async () => {
    const { controller, ended, fetch } = start();
    await vi.advanceTimersByTimeAsync(100);
    expect(fetch).toHaveBeenCalledTimes(2);
    controller.abort();
    // No time passes here. Before, this waited for the next poll.
    expect(await ended).toBe("AbortError");
    await vi.advanceTimersByTimeAsync(5000);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("keeps polling when nobody cancels", async () => {
    const { controller, ended, fetch } = start();
    await vi.advanceTimersByTimeAsync(3200);
    expect(fetch).toHaveBeenCalledTimes(4);
    controller.abort();
    await ended;
  });
});
