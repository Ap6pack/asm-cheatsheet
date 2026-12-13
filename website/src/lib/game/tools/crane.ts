import { fail, type CommandHandler } from "../shell/types";
import type { WorldRegistry } from "../types";
import { findHost, isUnderRoot, normaliseHostInput, scopeText, stableBetween } from "../world";

/**
 * World 13's second tool: crane (from go-containerregistry), which talks to
 * a container registry's v2 API. Simulated: catalog, ls, config and digest,
 * all read-only. The registries are in `world.registries`.
 */

const USAGE = [
  "Usage:",
  "  crane [command]",
  "",
  "Simulated commands:",
  "  catalog     List the repos in a registry",
  "  ls          List the tags in a repo",
  "  config      Get the config of an image",
  "  digest      Get the digest of an image",
];

/** A stable, fake sha256 for an image: 64 hex characters. */
function digestOf(ref: string): string {
  let hex = "";
  for (let i = 0; hex.length < 64; i++) hex += stableBetween(`${ref}#${i}`, 0x10000000, 0xffffffff).toString(16);
  return `sha256:${hex.slice(0, 64)}`;
}

/** "registry/repo:tag" → parts. A missing tag means latest. */
function parseRef(ref: string): { host: string; repo: string; tag: string } | null {
  const slash = ref.indexOf("/");
  if (slash < 1) return null;
  const host = normaliseHostInput(ref.slice(0, slash));
  let rest = ref.slice(slash + 1);
  let tag = "latest";
  const colon = rest.lastIndexOf(":");
  if (colon > 0) {
    tag = rest.slice(colon + 1);
    rest = rest.slice(0, colon);
  }
  return rest ? { host, repo: rest, tag } : null;
}

export const crane: CommandHandler = (args, ctx) => {
  const words: string[] = [];
  let fullRef = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--insecure" || a === "-v" || a === "--verbose") continue;
    if (a === "--full-ref") fullRef = true;
    else if (a === "--platform") i++;
    else if (a.startsWith("--platform=")) continue;
    else if (a === "-h" || a === "--help") return fail(["crane is a tool for managing container images", "", ...USAGE], 0, "info");
    else if (a.startsWith("-")) return fail(`Error: unknown flag: ${a}`, 1);
    else words.push(a);
  }
  const [sub, target] = words;
  if (!sub) return fail(["crane is a tool for managing container images", "", ...USAGE], 1, "info");
  if (!["catalog", "ls", "config", "digest"].includes(sub)) {
    return fail(`sim: only crane catalog, ls, config and digest are simulated. Pushing, copying or deleting images is outside an attack surface review.`, 1, "info");
  }
  if (!target) return fail(`Error: accepts 1 arg(s), received 0`, 1);

  const ref = sub === "catalog" ? { host: normaliseHostInput(target.replace(/\/$/, "")), repo: "", tag: "" } : parseRef(target);
  if (!ref) return fail(`Error: parsing reference "${target}": could not parse reference: ${target}`, 1);
  if (!isUnderRoot(ctx.world, ref.host)) return fail(`sim: this simulated internet only contains ${scopeText(ctx.world)}.`, 1, "info");
  const host = findHost(ctx.world, ref.host);
  if (!host || host.dns.nxdomain || (!host.dns.a && !host.dns.cname)) {
    return fail(`Error: Get "https://${ref.host}/v2/": dial tcp: lookup ${ref.host}: no such host`, 1);
  }
  const registry: WorldRegistry | undefined = ctx.world.registries?.find((r) => r.host === ref.host);
  if (!registry) {
    if (!host.http) return fail(`Error: Get "https://${ref.host}/v2/": dial tcp ${host.dns.a?.[0] ?? ref.host}:443: connect: connection refused`, 1);
    ctx.events.push({ type: "probe", host: ref.host });
    return fail(`Error: GET https://${ref.host}/v2/: unexpected status code 404 Not Found`, 1);
  }
  ctx.events.push({ type: "probe", host: ref.host });
  ctx.events.push({ type: "image", host: ref.host });
  if (!registry.anonymous) {
    const url = sub === "catalog" ? `https://${ref.host}/v2/_catalog?n=10000` : sub === "ls" ? `https://${ref.host}/v2/${ref.repo}/tags/list?n=1000` : `https://${ref.host}/v2/${ref.repo}/manifests/${ref.tag}`;
    return fail(`Error: GET ${url}: UNAUTHORIZED: authentication required; [map[Action:${sub === "catalog" ? "*" : "pull"} Class: Name:${sub === "catalog" ? "catalog" : ref.repo} Type:${sub === "catalog" ? "registry" : "repository"}]]`, 1);
  }

  if (sub === "catalog") {
    return { stdout: [...new Set(registry.images.map((i) => i.repo))].sort(), stderr: [], exitCode: 0 };
  }
  const tags = registry.images.filter((i) => i.repo === ref.repo);
  if (!tags.length) {
    return fail(`Error: reading tags for ${ref.host}/${ref.repo}: GET https://${ref.host}/v2/${ref.repo}/tags/list?n=1000: NAME_UNKNOWN: repository name not known to registry; map[name:${ref.repo}]`, 1);
  }
  if (sub === "ls") {
    return { stdout: tags.map((i) => (fullRef ? `${ref.host}/${ref.repo}:${i.tag}` : i.tag)), stderr: [], exitCode: 0 };
  }
  const image = tags.find((i) => i.tag === ref.tag);
  const full = `${ref.host}/${ref.repo}:${ref.tag}`;
  if (!image) {
    return fail(`Error: fetching ${sub === "config" ? "config" : "digest"}: reading image "${full}": GET https://${ref.host}/v2/${ref.repo}/manifests/${ref.tag}: MANIFEST_UNKNOWN: manifest unknown; map[Tag:${ref.tag}]`, 1);
  }
  if (sub === "digest") return { stdout: [digestOf(full)], stderr: [], exitCode: 0 };
  ctx.events.push({ type: "image", host: ref.host, ref: full });
  const config = {
    architecture: "amd64",
    created: image.created,
    os: "linux",
    config: { ...(image.user ? { User: image.user } : {}), Env: image.env, Cmd: image.cmd, WorkingDir: "/app" },
  };
  // crane prints the config as one line of JSON, ready for jq.
  return { stdout: [JSON.stringify(config)], stderr: [], exitCode: 0 };
};
