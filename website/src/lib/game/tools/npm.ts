import { fail, type CommandHandler } from "../shell/types";

/**
 * World 12's second tool: `npm view`, which asks the public npm registry
 * about a package. Only `view` (and its aliases) is simulated: nothing is
 * ever installed or published. The registry's contents are `world.packages`.
 */
const REGISTRY = "https://registry.npmjs.org";
const VIEW = new Set(["view", "v", "info", "show"]);

export const npm: CommandHandler = (args, ctx) => {
  const [sub, ...rest] = args;
  if (!sub || sub === "-h" || sub === "--help" || sub === "help") {
    return fail(["npm <command>", "", "Usage:", "", "npm view <package-spec> [<field>[.subfield]...]", "                 Show what the public registry knows about a package", "", "sim: only npm view is simulated. Nothing is installed or published."], sub ? 0 : 1, "info");
  }
  if (sub === "-v" || sub === "--version") return { stdout: ["10.9.2"], stderr: [], exitCode: 0 };
  if (!VIEW.has(sub)) {
    return fail(`sim: only "npm view <package>" is simulated. Installing or publishing packages is outside an attack surface review, and never needed here.`, 1, "info");
  }
  const operands = rest.filter((a) => !a.startsWith("-"));
  const json = rest.includes("--json");
  const [spec, field] = operands;
  if (!spec) return fail(["npm error code EUSAGE", "npm error", "npm error View registry info", "npm error", "npm error Usage:", "npm error npm view [<package-spec>] [<field>[.subfield]...]"], 1);
  // Drop a version range: "@scope/name@^1.2.0" → "@scope/name".
  const name = spec.startsWith("@") ? `@${spec.slice(1).split("@")[0]}` : spec.split("@")[0];
  const pkg = ctx.world.packages?.find((p) => p.name === name);
  ctx.events.push({ type: "package", name, published: !!pkg });
  if (!pkg) {
    // npm encodes the scope separator: @scope/name → @scope%2fname.
    const path = name.split("/").join("%2f");
    return fail([
      "npm error code E404",
      `npm error 404 Not Found - GET ${REGISTRY}/${path} - Not found`,
      "npm error 404",
      `npm error 404  '${name}@*' is not in this registry.`,
      "npm error 404",
      "npm error 404 Note that you can also install from a",
      "npm error 404 tarball, folder, http url, or git url.",
    ], 1);
  }
  const fields: Record<string, string> = {
    name: pkg.name,
    version: pkg.version,
    description: pkg.description,
    maintainers: pkg.maintainer,
    "dist-tags.latest": pkg.version,
    time: pkg.published,
  };
  if (field) {
    const v = fields[field];
    if (v === undefined) return { stdout: [], stderr: [], exitCode: 0 };
    return { stdout: [json ? JSON.stringify(field === "maintainers" ? [v] : v) : v], stderr: [], exitCode: 0 };
  }
  if (json) {
    return { stdout: [JSON.stringify({ name: pkg.name, version: pkg.version, description: pkg.description, maintainers: [pkg.maintainer], "dist-tags": { latest: pkg.version }, time: { modified: pkg.published } }, null, 2)], stderr: [], exitCode: 0 };
  }
  const tarball = `${REGISTRY}/${pkg.name}/-/${pkg.name.split("/").pop()}-${pkg.version}.tgz`;
  return {
    stdout: [
      "",
      `${pkg.name}@${pkg.version} | MIT | deps: none | versions: ${Number(pkg.version.split(".")[1] ?? 0) + 3}`,
      pkg.description,
      "",
      "dist",
      `.tarball: ${tarball}`,
      "",
      "maintainers:",
      `- ${pkg.maintainer}`,
      "",
      "dist-tags:",
      `latest: ${pkg.version}`,
      "",
      `published ${pkg.published} by ${pkg.maintainer}`,
    ],
    stderr: [],
    exitCode: 0,
  };
};
