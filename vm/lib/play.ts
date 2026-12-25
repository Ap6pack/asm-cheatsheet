// Play levels on the real machine with their own solutions, and check each
// ends with three stars. Usage: tsx play.ts <dist> [level-number...]
import { extractGameLevels, extractGameWorlds } from "../../website/src/lib/content/game";
import { applyEvents, callAvailable, levelStatus, makeCall, newRun } from "../../website/src/lib/game/level";
import { applyReport } from "../../website/src/lib/game/linux/report";
import { machineSpec, supportsLinux } from "../../website/src/lib/game/linux/spec";
import { createShellState } from "../../website/src/lib/game/shell";
// @ts-expect-error plain JavaScript
import { start } from "./machine.mjs";

async function main() {
  const [dist, ...only] = process.argv.slice(2);
  process.chdir(new URL("../../website", `file://${__filename}`).pathname);
  const worlds = extractGameWorlds();
  const boot = process.env.BOOT;
  const m = await start(boot ? { dist, boot } : { dist, state: `${dist}/state.bin.zst` });
  if (boot) await m.message("ready");
  let failed = 0;
  for (const level of extractGameLevels(worlds)) {
    const world = worlds.find((w) => w.id === level.world)!;
    if (!supportsLinux(world, level) || (only.length && !only.includes(String(level.number)))) continue;
    await m.level(machineSpec(world, level), Date.parse(world.clock));
    let shell = createShellState(world, level.tools, level.files, level.writable, level.startDay);
    let run = newRun(level);
    const judge = () => {
      for (const call of level.calls ?? []) {
        if (!run.calls[call.host] && callAvailable(call, run)) run = makeCall(level, run, call.host, call.verdict, shell)!.run;
      }
    };
    console.log(`\n=== Level ${level.number}: ${level.title}`);
    for (const command of level.solution) {
      const r = await m.run(command, 170000);
      const applied = applyReport(shell, r);
      shell = applied.state;
      run = applyEvents(world, level, run, applied.events, shell).run;
      judge();
      console.log(`$ ${command}   (${r.seconds.toFixed(1)}s, exit ${r.exit})`);
      if (process.env.VERBOSE) console.log(r.output, `\n   ${JSON.stringify(r.events)}`);
    }
    const s = levelStatus(level, run);
    const ok = s.complete && s.stars === 3;
    if (!ok) failed++;
    console.log(ok ? "PASS three stars" : `FAIL ${JSON.stringify({ ...s, done: run.completed })}`);
  }
  process.exit(failed ? 1 : 0);
}
main().catch((e) => {
  console.error(String(e));
  process.exit(1);
});
