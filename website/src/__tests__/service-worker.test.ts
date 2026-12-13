// @vitest-environment node
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it, vi } from "vitest";

function worker() {
  const listeners: Record<string, (event: object) => void> = {};
  const data = new Map<Request, Response>();
  const cache = {
    match: async (key: Request) => data.get(key),
    put: vi.fn(async (key: Request, response: Response) => { data.set(key, response); }),
  };
  const caches = {
    open: async () => cache,
    keys: async () => ["asm-cheatsheet-v1", "another-app"],
    delete: vi.fn(),
  };
  const fetch = vi.fn();
  const origin = "https://example.test";
  const self = {
    location: { origin },
    clients: { claim: vi.fn() },
    addEventListener: (name: string, fn: (event: object) => void) => { listeners[name] = fn; },
  };
  const code = readFileSync("public/sw.js", "utf8").replace("__NEXT_BUILD_ID__", "test");
  runInNewContext(code, { self, fetch, caches, URL });
  const request = new Request(origin + "/_next/static/test.js");
  async function dispatch(type = "fetch") {
    let result: Promise<Response> | undefined;
    let pending: Promise<void> | undefined;
    listeners[type]({
      request,
      respondWith: (p: Promise<Response>) => { result = p; },
      waitUntil: (p: Promise<void>) => { pending = p; },
    });
    await pending;
    return result;
  }
  return { cache, caches, dispatch, fetch };
}

it("retries a transient failure and caches only the successful script", async () => {
  const { fetch, dispatch, cache } = worker();
  fetch.mockResolvedValueOnce(new Response("error", { status: 503 }))
    .mockResolvedValueOnce(new Response("script"));
  expect((await dispatch())?.status).toBe(503);
  expect(cache.put).not.toHaveBeenCalled();
  expect((await dispatch())?.status).toBe(200);
  expect((await dispatch())?.status).toBe(200);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("honors no-store and returns the network response even if a write fails", async () => {
  const { fetch, dispatch, cache } = worker();
  fetch.mockResolvedValueOnce(new Response("", { headers: { "Cache-Control": "no-store" } }))
    .mockResolvedValueOnce(new Response("ok"));
  await dispatch();
  expect(cache.put).not.toHaveBeenCalled();
  cache.put.mockRejectedValueOnce(new Error("quota"));
  expect(await (await dispatch())?.text()).toBe("ok");
});

it("leaves other applications' caches alone", async () => {
  const { dispatch, caches } = worker();
  await dispatch("activate");
  expect(caches.delete.mock.calls).toEqual([["asm-cheatsheet-v1"]]);
});
