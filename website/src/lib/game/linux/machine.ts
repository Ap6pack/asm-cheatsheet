import image from "./image.json";
import type { CommandReport } from "./report";
import type { MachineSpec } from "./spec";

/**
 * A real Linux machine in the browser tab: v86 emulates a 32-bit PC, and
 * the image in public/linux/ (built by vm/build.sh) is a saved, running Alpine
 * Linux. The player's shell is on the first serial port; the agent that
 * reports what commands did is on the second. The machine has no network card.
 */

const BASE = `/linux/${image.version}`;
const MEMORY = 256 * 1024 * 1024;

export const DOWNLOAD_MB = { start: image.startMB, tools: image.toolsMB };

export const LICENSES_URL = `${BASE}/LICENSES.txt`;

interface Emulator {
  add_listener(event: string, listener: (arg: never) => void): void;
  serial0_send(text: string): void;
  serial_send_bytes(port: number, bytes: Uint8Array): void;
  create_file(path: string, data: Uint8Array): Promise<void>;
  destroy(): Promise<void>;
}

type AgentMessage = CommandReport | { type: "started" } | { type: "ready" } | { type: "error"; error: string };

export interface MachineEvents {
  /** From 0 to 1 while the machine downloads. */
  onProgress: (fraction: number) => void;
  onOutput: (bytes: Uint8Array) => void;
  onCommand: (report: CommandReport) => void;
}

export interface Machine {
  /** Reset the machine for a level: clean home directory, fresh shell. */
  level(spec: MachineSpec, now: number, size: { cols: number; rows: number }): Promise<void>;
  type(text: string): void;
  resize(cols: number, rows: number): void;
  destroy(): void;
}

/** v86 retries a failed download silently for ever, so the big one is fetched here. */
async function download(url: string, signal: AbortSignal, onProgress: (fraction: number) => void): Promise<ArrayBuffer> {
  try {
    const res = await fetch(url, { signal });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const total = Number(res.headers.get("content-length")) || image.startMB * 1e6;
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let loaded = 0;
    const reader = res.body.getReader();
    for (let r = await reader.read(); !r.done; r = await reader.read()) {
      chunks.push(r.value);
      loaded += r.value.length;
      onProgress(Math.min(1, loaded / total));
    }
    return await new Blob(chunks).arrayBuffer();
  } catch {
    throw new Error("The download failed. Check your connection and try again.");
  }
}

export async function startMachine(events: MachineEvents, signal: AbortSignal): Promise<Machine> {
  if (typeof WebAssembly === "undefined") throw new Error("This browser can't run WebAssembly.");
  const state = await download(`${BASE}/state.bin.zst`, signal, events.onProgress);
  const { V86 } = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ `${BASE}/libv86.mjs`)) as {
    V86: new (options: object) => Emulator;
  };
  const emulator = new V86({
    wasm_path: `${BASE}/v86.wasm`,
    memory_size: MEMORY,
    vga_memory_size: 1024 * 1024,
    initial_state: { buffer: state },
    filesystem: { basefs: `${BASE}/fs.json`, baseurl: `${BASE}/fs/` },
    uart1: true,
    disable_keyboard: true,
    disable_mouse: true,
    disable_speaker: true,
    autostart: true,
  });

  let started: { resolve: () => void; reject: (e: Error) => void } | null = null;
  let line: number[] = [];
  const decoder = new TextDecoder();
  emulator.add_listener("serial1-output-byte", (byte: number) => {
    if (byte !== 10) return void line.push(byte);
    const text = decoder.decode(new Uint8Array(line));
    line = [];
    let message: AgentMessage;
    try {
      message = JSON.parse(text);
    } catch {
      return;
    }
    if (message.type === "command") events.onCommand(message);
    else if (message.type === "started") started?.resolve();
    else if (message.type === "error") started?.reject(new Error(message.error));
  });

  // Hand output over in batches; one call per byte would swamp the terminal.
  let pending: number[] = [];
  emulator.add_listener("serial0-output-byte", (byte: number) => {
    if (pending.push(byte) > 1) return;
    setTimeout(() => {
      events.onOutput(new Uint8Array(pending));
      pending = [];
    }, 8);
  });

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      void emulator.destroy();
      reject(new Error("It took too long. Check your connection and try again."));
    }, 60_000);
    emulator.add_listener("emulator-started", () => (clearTimeout(timer), resolve()));
  });

  // The recon tools are only read from the network when first run. Fetching
  // them now fills the browser's cache, so that first run is quicker.
  void (async () => {
    for (const file of image.preload) await fetch(`${BASE}/${file}`, { signal }).then((r) => r.arrayBuffer()).catch(() => undefined);
  })();

  const control = (message: object) =>
    emulator.serial_send_bytes(1, new TextEncoder().encode(`${JSON.stringify(message)}\n`));
  let levels = 0;
  return {
    async level(spec, now, size) {
      // A new name each time: the machine caches files it has read.
      const path = `/level-${levels++}.json`;
      await emulator.create_file(path, new TextEncoder().encode(JSON.stringify(spec)));
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("The machine didn't answer. Try again.")), 60_000);
        started = {
          resolve: () => (clearTimeout(timer), resolve()),
          reject: (e) => (clearTimeout(timer), reject(e)),
        };
        control({ op: "level", path, now, ...size });
      });
    },
    type: (text) => emulator.serial0_send(unescape(encodeURIComponent(text))),
    resize: (cols, rows) => control({ op: "resize", cols, rows }),
    destroy: () => void emulator.destroy(),
  };
}
