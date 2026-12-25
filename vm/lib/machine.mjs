// Start the image in Node. Used to take the snapshot and to test the image.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, "../../website/package.json"));
export const v86Dir = dirname(require.resolve("v86/package.json"));

export const MEMORY = 256 * 1024 * 1024;
export const PROMPT = /analyst@asm-lab:[^\n]*\$(\x1b\[[0-9;?]*[a-zA-Z])* $/;

const buffer = (path) => {
  const b = readFileSync(path);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
};

/**
 * Boot from the kernel, or from `state` when given. `run` keeps level file names
 * unique: the machine remembers the content of names it has read before.
 */
export async function start({ dist, boot, state, run = "play" }) {
  const { V86 } = await import(join(v86Dir, "build/libv86.mjs"));
  const emulator = new V86({
    wasm_path: join(v86Dir, "build/v86.wasm"),
    memory_size: MEMORY,
    vga_memory_size: 1024 * 1024,
    filesystem: { basefs: join(dist, "fs.json"), baseurl: join(dist, "fs/") },
    uart1: true,
    disable_speaker: true,
    autostart: true,
    ...(state
      ? { initial_state: { buffer: buffer(state) } }
      : {
          bios: { buffer: buffer(join(boot, "seabios.bin")) },
          vga_bios: { buffer: buffer(join(boot, "vgabios.bin")) },
          bzimage: { buffer: buffer(join(boot, "vmlinuz")) },
          initrd: { buffer: buffer(join(boot, "initrd.gz")) },
          // init_on_free zeroes freed memory, which keeps the snapshot small.
          cmdline: "console=ttyS0 quiet rdinit=/init tsc=reliable mitigations=off random.trust_cpu=on init_on_free=1",
        }),
  });
  const m = {
    emulator,
    screen: "",
    messages: [],
    cursor: 0,
    async until(test, ms, what) {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        const r = test();
        if (r) return r;
        await new Promise((r) => setTimeout(r, 20));
      }
      throw new Error(`timed out waiting for ${what}\n${m.screen.slice(-1500)}`);
    },
    message: (type, ms = 30000) =>
      m.until(() => {
        for (; m.cursor < m.messages.length; m.cursor++) if (m.messages[m.cursor].type === type) return m.messages[m.cursor++];
      }, ms, `a "${type}" message`),
    control: (o) => emulator.serial_send_bytes(1, new TextEncoder().encode(`${JSON.stringify(o)}\n`)),
    type: (text) => emulator.serial0_send(text),
    /** Run a command line and return what it printed and what the agent reported. */
    async run(command, ms = 60000) {
      const t = Date.now();
      const from = m.screen.length;
      m.type(`${command}\n`);
      const report = await m.message("command", ms);
      await m.until(() => PROMPT.test(m.screen), 5000, "the prompt");
      const text = m.screen.slice(from).replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "").replace(/\r/g, "");
      return { ...report, output: text.split("\n").slice(1, -1).join("\n"), seconds: (Date.now() - t) / 1000 };
    },
    levels: 0,
    async level(spec, now) {
      const path = `/${run}-${m.levels++}.json`;
      await emulator.create_file(path, new TextEncoder().encode(JSON.stringify(spec)));
      m.screen = "";
      m.control({ op: "level", path, cols: 120, rows: 30, now });
      const r = await m.until(() => m.messages.slice(m.cursor).find((x) => x.type === "started" || x.type === "error"), 30000, "the level");
      if (r.type === "error") throw new Error(r.error);
      await m.until(() => PROMPT.test(m.screen), 20000, "the prompt");
    },
  };
  const utf8 = [new TextDecoder(), new TextDecoder()];
  let line = "";
  emulator.add_listener("serial0-output-byte", (b) => (m.screen += utf8[0].decode(new Uint8Array([b]), { stream: true })));
  emulator.add_listener("serial1-output-byte", (b) => {
    const c = utf8[1].decode(new Uint8Array([b]), { stream: true });
    if (c !== "\n") return void (line += c);
    try {
      m.messages.push(JSON.parse(line));
    } catch {
      m.messages.push({ type: "garbled", line });
    }
    line = "";
  });
  await m.until(() => emulator.is_running(), 30000, "the machine to start");
  return m;
}
