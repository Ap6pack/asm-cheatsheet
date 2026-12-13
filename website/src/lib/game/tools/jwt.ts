import { fail, type CommandHandler } from "../shell/types";

/**
 * World 14's tool: jwt (jwt-cli), which decodes a JSON Web Token so you can
 * read its header and claims. Only `jwt decode` is simulated: it needs no
 * key, because a JWT's header and claims are only base64url-encoded, not
 * encrypted. Verifying or signing tokens is outside an attack surface review.
 */

const USAGE = [
  "Usage: jwt <COMMAND>",
  "",
  "Simulated commands:",
  "  decode  Decode a JWT (pass - to read it from standard input)",
  "",
  "Options for decode:",
  "  -j, --json  Render the decoded JWT as JSON",
];

/** base64url (no padding) → text, or null if it isn't valid. */
export function base64UrlDecode(segment: string): string | null {
  if (!/^[A-Za-z0-9_-]*$/.test(segment) || segment.length % 4 === 1) return null;
  const b64 = segment.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((segment.length + 3) % 4);
  try {
    const binary = atob(b64);
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** Decode a token's header and claims, or say what's wrong with it. */
export function decodeJwt(token: string): { header: Record<string, unknown>; claims: Record<string, unknown> } | { error: string } {
  const parts = token.split(".");
  if (parts.length !== 3) return { error: "The JWT provided is invalid because it doesn't have three parts separated by dots" };
  const json = (seg: string): Record<string, unknown> | null => {
    const text = base64UrlDecode(seg);
    if (text === null) return null;
    try {
      const v: unknown = JSON.parse(text);
      return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  };
  const header = json(parts[0]);
  if (!header) return { error: "The JWT provided is invalid because the header is not valid base64url-encoded JSON" };
  const claims = json(parts[1]);
  if (!claims) return { error: "The JWT provided is invalid because the claims are not valid base64url-encoded JSON" };
  return { header, claims };
}

const pretty = (v: unknown) => JSON.stringify(v, null, 2).split("\n");

export const jwt: CommandHandler = (args, ctx) => {
  const words: string[] = [];
  let json = false;
  for (const a of args) {
    if (a === "-j" || a === "--json") json = true;
    else if (a === "-h" || a === "--help") return fail(["A super fast CLI tool to decode and encode JWTs", "", ...USAGE], 0, "info");
    else if (a === "-" || !a.startsWith("-")) words.push(a);
    else if (["-S", "--secret", "-A", "--alg", "-o", "--out", "--date", "--iso8601"].includes(a)) {
      return fail("sim: decode only reads a token. Verifying signatures needs the issuer's key, and isn't simulated.", 1, "info");
    } else return fail([`error: unexpected argument '${a}' found`, "", "For more information, try '--help'."], 2);
  }
  const [sub, given] = words;
  if (!sub) return fail(["A super fast CLI tool to decode and encode JWTs", "", ...USAGE], 2, "info");
  if (sub === "encode") return fail("sim: only jwt decode is simulated. Minting tokens is outside an attack surface review.", 1, "info");
  if (sub !== "decode") return fail([`error: unrecognized subcommand '${sub}'`, "", "For more information, try '--help'."], 2);
  if (!given) return fail(["error: the following required arguments were not provided:", "  <JWT>", "", "Usage: jwt decode <JWT>"], 2);

  let token = given;
  if (given === "-") {
    if (ctx.stdin === null) return fail("sim: jwt decode - reads the token from a pipe, e.g. `... | grep -o 'eyJ[^\"]*' | jwt decode -`.", 1, "info");
    token = ctx.stdin.map((l) => l.trim()).find((l) => l !== "") ?? "";
  }
  token = token.trim().replace(/^Bearer\s+/i, "");
  const decoded = decodeJwt(token);
  if ("error" in decoded) return fail(decoded.error, 1);

  const known = ctx.world.tokens?.find((t) => t.token === token);
  if (known) ctx.events.push({ type: "jwt", host: known.host, sub: String(decoded.claims.sub ?? "") });

  if (json) return { stdout: pretty({ header: decoded.header, payload: decoded.claims }), stderr: [], exitCode: 0 };
  return {
    stdout: ["", "Token header", "------------", ...pretty(decoded.header), "", "Token claims", "------------", ...pretty(decoded.claims)],
    stderr: [],
    exitCode: 0,
  };
};
