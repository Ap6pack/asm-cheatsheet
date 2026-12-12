import { writeFileLines } from "../shell/fs";
import { err, fail, info, type CommandHandler, type OutputLine } from "../shell/types";
import { findHost, formatDigWhen, isUnderRoot, normaliseHostInput, ptrLookup, resolve, stableBetween, scopeText, roots, rootFor, apexFor } from "../world";
import { flagString, parseGoFlags, readTargets } from "./args";

/** DNS lookups: dig, and dnsx for resolving lists. */

const TYPES = ["A", "AAAA", "CNAME", "MX", "TXT", "NS", "SOA", "ANY"];

export const dig: CommandHandler = (args, ctx) => {
  let short = false;
  let answerOnly = false;
  let type = "A";
  let name: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "+short") short = true;
    else if (a === "+noall") answerOnly = true;
    else if (a === "+answer" || a.startsWith("@") || a.startsWith("+")) continue;
    else if (a === "-t") type = (args[++i] ?? "A").toUpperCase();
    else if (TYPES.includes(a.toUpperCase()) && name !== undefined) type = a.toUpperCase();
    else if (a.startsWith("-")) return fail(`Invalid option: ${a}`);
    else name = a;
  }
  if (!name) return fail(info("Usage: dig <name> [type] [+short]  e.g. dig www.example.com").text, 1, "info");

  const world = ctx.world;
  const fqdn = normaliseHostInput(name);
  const stderr: OutputLine[] = [];
  if (!isUnderRoot(world, fqdn)) stderr.push(info(`sim: this simulated internet only contains ${scopeText(world)}.`));
  const host = findHost(world, fqdn);
  const isApex = roots(world).includes(fqdn);
  const res = resolve(world, fqdn);
  const nx = !isApex && res.nxdomain;
  if (host) ctx.events.push({ type: "resolve", host: host.name });
  if (res.wildcard) ctx.events.push({ type: "wildcard", name: fqdn });

  const answers: string[] = [];
  const rec = (n: string, ttl: number, t: string, v: string) => `${n}.\t${ttl}\tIN\t${t}\t${v}`;
  if (isApex) {
    const apex = apexFor(world, fqdn);
    if (type === "MX") apex.mx?.forEach((v) => answers.push(rec(fqdn, 3600, "MX", `${v}.`)));
    else if (type === "TXT") apex.txt?.forEach((v) => answers.push(rec(fqdn, 3600, "TXT", `"${v}"`)));
    else if (type === "NS") apex.ns?.forEach((v) => answers.push(rec(fqdn, 86400, "NS", `${v}.`)));
    else if (type === "A") apex.a?.forEach((v) => answers.push(rec(fqdn, 300, "A", v)));
  } else if (host && !nx) {
    if (type === "TXT") host.dns.txt?.forEach((v) => answers.push(rec(fqdn, 300, "TXT", `"${v}"`)));
    else if (res.cname && (type === "A" || type === "CNAME" || type === "ANY")) {
      answers.push(rec(fqdn, 300, "CNAME", `${res.cname}.`));
      if (type !== "CNAME") res.addresses.forEach((ip) => answers.push(rec(res.cname!, 60, "A", ip)));
    } else if (type === "A" || type === "ANY") res.addresses.forEach((ip) => answers.push(rec(fqdn, 300, "A", ip)));
  } else if (res.wildcard && (type === "A" || type === "ANY")) {
    res.addresses.forEach((ip) => answers.push(rec(fqdn, 300, "A", ip)));
  }

  if (short) {
    return { stdout: answers.map((l) => l.split("\t").at(-1)!), stderr, exitCode: 0 };
  }
  const status = nx ? "NXDOMAIN" : "NOERROR";
  const zone = rootFor(world, fqdn) ?? world.rootDomain;
  const soa = `${zone}.\t900\tIN\tSOA\tns1.${zone}. hostmaster.${zone}. 2026120701 7200 900 1209600 900`;
  const authority = answers.length === 0 ? [soa] : [];
  if (answerOnly) return { stdout: answers, stderr, exitCode: 0 };
  const out = [
    `; <<>> DiG 9.18.39 <<>> ${args.join(" ")}`,
    ";; global options: +cmd",
    ";; Got answer:",
    `;; ->>HEADER<<- opcode: QUERY, status: ${status}, id: ${stableBetween(fqdn + type, 1000, 65000)}`,
    `;; flags: qr rd ra; QUERY: 1, ANSWER: ${answers.length}, AUTHORITY: ${authority.length}, ADDITIONAL: 1`,
    "",
    ";; QUESTION SECTION:",
    `;${fqdn}.\t\tIN\t${type}`,
    "",
    ...(answers.length ? [";; ANSWER SECTION:", ...answers, ""] : []),
    ...(authority.length ? [";; AUTHORITY SECTION:", ...authority, ""] : []),
    `;; Query time: ${stableBetween(fqdn, 8, 40)} msec`,
    ";; SERVER: 127.0.0.53#53(127.0.0.53) (UDP)",
    `;; WHEN: ${formatDigWhen(ctx.now)}`,
    `;; MSG SIZE  rcvd: ${60 + answers.join("").length}`,
  ];
  return { stdout: out, stderr, exitCode: 0 };
};

export const dnsx: CommandHandler = (args, ctx) => {
  const parsed = parseGoFlags(args, {
    l: { value: true, aliases: ["list"] },
    d: { value: true, aliases: ["domain"] },
    w: { value: true, aliases: ["wordlist"] },
    ptr: {},
    silent: {},
    a: {},
    cname: {},
    resp: { aliases: ["re"] },
    "resp-only": { aliases: ["ro"] },
    nc: { aliases: ["no-color"] },
    o: { value: true, aliases: ["output"] },
    r: { value: true, aliases: ["resolver"] },
  });
  if ("error" in parsed) return fail(`[FTL] Could not read flags: ${parsed.error}`);
  const wordlist = flagString(parsed, "w");
  const domains = flagString(parsed, "d");
  // With -w, -d names the domain(s) to brute-force: every word becomes word.domain.
  const input = wordlist
    ? readTargets(ctx, { file: wordlist })
    : readTargets(ctx, { file: flagString(parsed, "l"), targets: domains });
  if ("error" in input) return fail(`[FTL] Could not read input file: ${input.error}`);
  if (wordlist) {
    if (!domains) return fail("[FTL] -w (wordlist) needs -d with the domain to brute-force");
    input.targets = domains.split(",").flatMap((d) => input.targets.map((w) => `${w}.${d.trim()}`));
  }
  if (input.targets.length === 0) return fail("dnsx needs names: -l subs.txt, or pipe them in (subfinder ... | dnsx)", 1, "info");

  const world = ctx.world;
  if (parsed.flags.has("ptr")) {
    const out: string[] = [];
    const found: string[] = [];
    for (const raw of input.targets) {
      const ip = raw.trim();
      const name = ptrLookup(world, ip);
      if (!name) continue;
      found.push(name);
      ctx.events.push({ type: "resolve", host: name });
      if (parsed.flags.has("resp-only")) out.push(name);
      else out.push(parsed.flags.has("resp") ? `${ip} [PTR] [${name}]` : ip);
    }
    if (found.length) ctx.events.push({ type: "discover", hosts: found, via: "ptr" });
    const stderr: OutputLine[] = [];
    const file = flagString(parsed, "o");
    if (file) {
      const problem = writeFileLines(ctx.state, file, out, false);
      if (problem) stderr.push(err(`[ERR] ${problem}`));
    }
    return { stdout: out, stderr, exitCode: 0 };
  }
  const wantCname = parsed.flags.has("cname");
  const wantA = parsed.flags.has("a") || !wantCname;
  const resp = parsed.flags.has("resp");
  const respOnly = parsed.flags.has("resp-only");
  const out: string[] = [];
  for (const raw of input.targets) {
    const name = normaliseHostInput(raw);
    const host = findHost(world, name);
    if (host) ctx.events.push({ type: "resolve", host: host.name });
    const res = resolve(world, name);
    if (res.nxdomain) continue;
    if (wantCname && res.cname) {
      if (respOnly) out.push(res.cname);
      else out.push(resp ? `${name} [CNAME] [${res.cname}]` : name);
    }
    if (wantA && res.addresses.length && !(wantCname && !parsed.flags.has("a"))) {
      if (respOnly) out.push(...res.addresses);
      else out.push(resp ? `${name} [A] [${res.addresses.join(",")}]` : name);
    }
  }
  const stderr: OutputLine[] = [];
  const file = flagString(parsed, "o");
  if (file) {
    const problem = writeFileLines(ctx.state, file, out, false);
    if (problem) stderr.push(err(`[ERR] ${problem}`));
  }
  return { stdout: [...new Set(out)], stderr, exitCode: 0 };
};
