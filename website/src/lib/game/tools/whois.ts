import { fail, info, type CommandHandler } from "../shell/types";
import { apexFor, isLapsed, normaliseHostInput, rootFor, scopeText, stableBetween } from "../world";

/**
 * World 9's tool: whois, which asks the domain registry who registered a
 * domain, when, and through which registrar. It never touches the target.
 * Registration records are keyed by registered domain in `world.whois`.
 */

const stamp = (iso: string) => (iso.length === 10 ? `${iso}T${String(stableBetween(iso, 10, 23))}:${String(stableBetween(`${iso}m`, 10, 59))}:07Z` : iso);

export const whois: CommandHandler = (args, ctx) => {
  const target = args.find((a) => !a.startsWith("-"));
  if (!target) return fail("Usage: whois [OPTION]... OBJECT...", 1);
  const world = ctx.world;
  const name = normaliseHostInput(target);
  const root = rootFor(world, name);
  const record = world.whois?.[name];
  // A lapsed domain has no record either, but finding that out is the point.
  if (!record && isLapsed(world, name)) {
    ctx.events.push({ type: "whois", domain: name });
    return { stdout: [`No match for "${name.toUpperCase()}".`, `>>> Last update of whois database: ${ctx.now.toISOString().slice(0, 19)}Z <<<`], stderr: [], exitCode: 1 };
  }
  if (!record) {
    const hint = root && root !== name
      ? info(`sim: whois looks up registered domains, not hostnames. Try whois ${root}`)
      : info(`sim: only ${scopeText(world)} exist in this simulation.`);
    return { stdout: [`No match for "${name.toUpperCase()}".`, `>>> Last update of whois database: ${ctx.now.toISOString().slice(0, 19)}Z <<<`], stderr: [hint], exitCode: 1 };
  }
  ctx.events.push({ type: "whois", domain: name });
  const ns = record.ns ?? apexFor(world, name).ns ?? [];
  const registrarSlug = record.registrar.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const created = stamp(record.created);
  return {
    stdout: [
      `   Domain Name: ${name.toUpperCase()}`,
      `   Registry Domain ID: ${stableBetween(name, 1_000_000_000, 2_999_999_999)}_DOMAIN_EXAMPLE-VRSN`,
      `   Registrar WHOIS Server: whois.${registrarSlug}.example`,
      ...(record.updated ? [`   Updated Date: ${stamp(record.updated)}`] : []),
      `   Creation Date: ${created}`,
      `   Registry Expiry Date: ${stamp(record.expires)}`,
      `   Registrar: ${record.registrar}`,
      ...ns.map((n) => `   Name Server: ${n.toUpperCase()}`),
      `   DNSSEC: unsigned`,
      `Registrant Organization: ${record.registrant}`,
      `Registrant Country: ${record.country}`,
      `>>> Last update of whois database: ${ctx.now.toISOString().slice(0, 19)}Z <<<`,
    ],
    stderr: [],
    exitCode: 0,
  };
};
