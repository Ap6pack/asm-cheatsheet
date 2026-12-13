import { isShadow, type LevelRun, type LevelStatus } from "./level";
import type { GameLevel, GameWorld } from "./types";

/**
 * Badges. Each is checked after every command and call; earning one pays XP
 * once, ever. Kept small and specific so each one teaches or celebrates
 * something real.
 */

export interface AchievementContext {
  level: GameLevel;
  world: GameWorld;
  run: LevelRun;
  status: LevelStatus;
  /** Best stars per level slug, including this run if it's complete. */
  stars: Record<string, number>;
  /** Slugs of every level in this level's world. */
  worldLevels: string[];
  streak: number;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  /** An emoji: decorative, so it's hidden from screen readers. */
  icon: string;
  xp: number;
  check: (c: AchievementContext) => boolean;
}

const D = "bramblebean.example";
const K = "kestrelfreight.example";
const H = "halcyonlabs.example";
const T = "tidewell.example";
const L = "larkspurhealth.example";
const A = "ashgrove.example";
const W = "wrenfield.example";
const M = "marrowfield.example";
const called = (c: AchievementContext, host: string, verdict: "finding" | "fine", root = D) =>
  c.run.calls[`${host}.${root}`]?.verdict === verdict;
const won = (c: AchievementContext, slug: string) => c.level.slug === slug && c.status.complete;

export const ACHIEVEMENTS: Achievement[] = [
  { id: "first-light", title: "First Light", icon: "💡", xp: 15, description: "Finish Lights On.", check: (c) => won(c, "lights-on") },
  { id: "shadow-spotter", title: "Shadow Spotter", icon: "👀", xp: 15, description: "Reveal a host that isn't on the asset register.", check: (c) => c.run.revealed.some((h) => isShadow(c.world, h)) },
  { id: "pipeline-pro", title: "Pipeline Pro", icon: "🔗", xp: 15, description: "Pipe one ASM tool into another.", check: (c) => c.run.pipelines > 0 },
  { id: "rtfm", title: "RTFM", icon: "📖", xp: 10, description: "Read a tool's manual with man.", check: (c) => c.run.eggs.includes("rtfm") },
  { id: "bucket-list", title: "Bucket List", icon: "🪣", xp: 25, description: "Report a dangling S3 bucket before anyone claims it.", check: (c) => called(c, "holiday", "finding") },
  { id: "hostile-takeover", title: "Hostile Takeover", icon: "🏴‍☠️", xp: 25, description: "Spot a subdomain someone already took over.", check: (c) => called(c, "pumpkin", "finding") },
  { id: "scope-keeper", title: "Scope Keeper", icon: "🛡️", xp: 20, description: "Finish Knock Knock without one scope violation.", check: (c) => c.level.slug === "knock-knock" && c.status.complete && c.run.scopeBlocks.length === 0 },
  { id: "sharp-eye", title: "Sharp Eye", icon: "🎯", xp: 20, description: "Finish a level with every call right.", check: (c) => c.status.complete && (c.level.calls?.length ?? 0) > 0 && c.status.wrongCalls === 0 },
  { id: "under-par", title: "Under Par", icon: "⛳", xp: 20, description: "Earn three stars on any level.", check: (c) => c.status.stars === 3 },
  { id: "time-traveller", title: "Time Traveller", icon: "📜", xp: 25, description: "Find a host in certificate logs that subfinder missed.", check: (c) => c.run.ct.includes(`beanpay.${D}`) },
  { id: "nice-try", title: "Nice Try", icon: "🙅", xp: 10, description: "Try to become root.", check: (c) => c.run.eggs.includes("sudo") },
  { id: "caffeinated", title: "Caffeinated", icon: "☕", xp: 10, description: "Order the house special.", check: (c) => c.run.eggs.includes("coffee") },
  { id: "on-a-roll", title: "On a Roll", icon: "🔥", xp: 25, description: "Finish a level on three consecutive days.", check: (c) => c.status.complete && c.streak >= 3 },
  { id: "steady-week", title: "Steady Week", icon: "📅", xp: 50, description: "Finish a level on seven consecutive days.", check: (c) => c.status.complete && c.streak >= 7 },
  { id: "daily-practice", title: "Daily Practice", icon: "🏆", xp: 100, description: "Finish a level on 30 consecutive days.", check: (c) => c.status.complete && c.streak >= 30 },
  { id: "shadow-hunter", title: "Shadow Hunter", icon: "🌒", xp: 50, description: "Beat the attacker in Race the Shadow.", check: (c) => won(c, "race-the-shadow") },
  { id: "perfectionist", title: "Perfectionist", icon: "🌟", xp: 50, description: "Three stars on every level of a world.", check: (c) => c.worldLevels.length > 0 && c.worldLevels.every((s) => c.stars[s] === 3) },
  // World 2: Kestrel Freight.
  { id: "delta-hunter", title: "Delta Hunter", icon: "🆕", xp: 20, description: "Finish Night Shift: probe only what's new.", check: (c) => won(c, "night-shift") },
  { id: "signal-over-noise", title: "Signal over Noise", icon: "📶", xp: 20, description: "Save a findings file with no [info] noise in it.", check: (c) => won(c, "severity-matters") },
  { id: "kev-catcher", title: "KEV Catcher", icon: "🧯", xp: 25, description: "Report a bug from CISA's Known Exploited Vulnerabilities list.", check: (c) => ["wiki", "legacy-vpn", "kb-old"].some((h) => called(c, h, "finding", K)) },
  { id: "off-the-map", title: "Off the Map", icon: "🗺️", xp: 25, description: "Find a host by its address alone (reverse DNS).", check: (c) => c.run.ptr.length > 0 },
  { id: "receipts", title: "Receipts", icon: "🧾", xp: 20, description: "Fetch the exact file a scanner flagged, to prove it.", check: (c) => c.run.fetched.length > 0 },
  { id: "wildcard-tamer", title: "Wildcard Tamer", icon: "🃏", xp: 20, description: "Catch wildcard DNS answering for a name that doesn't exist.", check: (c) => c.run.wildcard },
  { id: "spray-stopper", title: "Spray Stopper", icon: "☂️", xp: 50, description: "Beat the botnet in Spray Night.", check: (c) => won(c, "spray-night") },
  // World 3: Halcyon Labs.
  { id: "pattern-spotter", title: "Pattern Spotter", icon: "🧩", xp: 20, description: "Find a host by guessing its name from the ones you know.", check: (c) => [`app-dev.${H}`, `chat-staging.${H}`, `ml-api.${H}`].some((h) => c.run.resolved.includes(h)) },
  { id: "source-diver", title: "Source Diver", icon: "🤿", xp: 20, description: "Find a host that only a site's JavaScript mentions.", check: (c) => [`backoffice.${H}`, `inference.${H}`].some((h) => c.run.crawled.includes(h)) },
  { id: "still-works", title: "It Still Works", icon: "🔑", xp: 25, description: "Find a verified secret in a repository's history.", check: (c) => c.run.verified.length > 0 },
  { id: "shadow-ai", title: "Shadow AI", icon: "🤖", xp: 25, description: "Get a model server to list its models without logging in.", check: (c) => c.run.fetched.some((f) => f.endsWith(" /api/tags")) },
  { id: "origin-finder", title: "Origin Finder", icon: "🎯", xp: 25, description: "Report a server that lets attackers skip the CDN.", check: (c) => called(c, "www-origin", "finding", H) },
  { id: "rush-stopper", title: "Rush Stopper", icon: "🏁", xp: 50, description: "Beat the attacker in Model Rush.", check: (c) => won(c, "model-rush") },
  // World 4: Coralpoint & Tidewell.
  { id: "family-tree", title: "Family Tree", icon: "🌳", xp: 20, description: "Find an acquired company's host in its parent's certificate.", check: (c) => c.run.tlsNames.some((h) => h.endsWith(`.${T}`)) },
  { id: "best-before", title: "Best Before", icon: "🥛", xp: 20, description: "Catch a certificate that has expired.", check: (c) => Object.values(c.run.tls).some((issues) => issues.includes("expired")) },
  { id: "zombie-hunter", title: "Zombie Hunter", icon: "🧟", xp: 25, description: "Prove a deprecated API still hands out data.", check: (c) => c.run.fetched.some((f) => f.startsWith(`legacy-api.${T} /v1/export`)) },
  { id: "dangling-detector", title: "Dangling Detector", icon: "🪝", xp: 25, description: "Find a subdomain anyone could take over.", check: (c) => Object.values(c.run.vulns).some((ids) => ids.some((id) => id.startsWith("takeover:"))) },
  { id: "edge-aware", title: "Edge Aware", icon: "☁️", xp: 20, description: "Finish Open Doors without port-scanning a CDN.", check: (c) => c.level.slug === "open-doors" && c.status.complete && c.run.scopeBlocks.length === 0 },
  { id: "day-one", title: "Day One", icon: "🤝", xp: 50, description: "Beat the attacker on the day the deal closed.", check: (c) => won(c, "day-one") },
  // World 5: Larkspur Health.
  { id: "bucket-brigade", title: "Bucket Brigade", icon: "🗄️", xp: 20, description: "Find cloud storage by guessing its name.", check: (c) => c.run.clouds.length > 0 },
  { id: "not-yours", title: "Not Yours", icon: "🌼", xp: 25, description: "Spot a bucket that only looks like your client's.", check: (c) => c.run.calls["larkspur-tmp.s3.amazonaws.com"]?.verdict === "fine" },
  { id: "zero-packets", title: "Zero Packets", icon: "🔭", xp: 20, description: "Find a server through a search engine's index.", check: (c) => c.run.searched.length > 0 },
  { id: "heap-of-trouble", title: "Heap of Trouble", icon: "🧠", xp: 20, description: "Find an exposed heap dump.", check: (c) => c.run.fetched.some((f) => f.endsWith(" /actuator/heapdump")) },
  { id: "calibrated", title: "Calibrated", icon: "🎚️", xp: 20, description: "Filter a catch-all server's noise out of a fuzzing run.", check: (c) => won(c, "everything-is-200") },
  { id: "recycled", title: "Recycled", icon: "♻️", xp: 25, description: "Report a DNS record pointing at a cloud address your client gave back.", check: (c) => called(c, "billing", "finding", L) },
  { id: "storm-chaser", title: "Storm Chaser", icon: "⛈️", xp: 50, description: "Beat the crawler in Cloud Burst.", check: (c) => won(c, "cloud-burst") },
  // World 6: Ashgrove.
  { id: "lucky-guess", title: "Lucky Guess", icon: "🎲", xp: 20, description: "Find a host no passive source knows, by brute force.", check: (c) => c.run.bruted.length > 0 },
  { id: "butler-did-it", title: "The Butler Did It", icon: "🤵", xp: 25, description: "Report an internet-facing Jenkins with a known exploited bug.", check: (c) => called(c, "jenkins", "finding", A) },
  { id: "signal-not-noise", title: "Signal, Not Noise", icon: "📣", xp: 20, description: "Send an alert that holds only what's new.", check: (c) => won(c, "ping-me") },
  { id: "night-shift", title: "Night Shift", icon: "🌙", xp: 25, description: "Wake up to an alert your cron job sent.", check: (c) => won(c, "set-and-forget") },
  { id: "change-detector", title: "Change Detector", icon: "🔀", xp: 25, description: "Alert on a known host whose page changed.", check: (c) => c.run.alerts.some((b) => b.some((l) => l.includes("Index of /statements"))) },
  { id: "week-on-call", title: "Week on Call", icon: "📟", xp: 50, description: "Beat the attacker through five mornings in On Call.", check: (c) => won(c, "on-call") },
  // World 7: Wrenfield.
  { id: "zone-transfer", title: "Whole Zone", icon: "📜", xp: 25, description: "Get a nameserver to hand over its whole zone.", check: (c) => c.run.axfr.length > 0 },
  { id: "postmaster", title: "Postmaster", icon: "✉️", xp: 25, description: "Spot every domain someone could send fake mail from.", check: (c) => won(c, "return-to-sender") },
  { id: "name-tags", title: "Name Tags", icon: "📇", xp: 20, description: "Harvest staff e-mail addresses from public sources.", check: (c) => won(c, "who-works-here") },
  { id: "lame-duck", title: "Lame Duck", icon: "🦆", xp: 30, description: "Report a delegation to nameservers that no longer hold the zone.", check: (c) => called(c, "elections", "finding", W) },
  { id: "locksmith", title: "Locksmith", icon: "🔐", xp: 20, description: "Catch a server still offering TLS 1.0.", check: (c) => Object.values(c.run.tls).some((issues) => issues.includes("deprecated")) },
  { id: "returning-officer", title: "Returning Officer", icon: "🗳️", xp: 50, description: "Beat the attacker to every weakness on Polling Day.", check: (c) => won(c, "polling-day") },
  // World 8: Marrowfield.
  { id: "silent-recon", title: "Silent Recon", icon: "🛰️", xp: 20, description: "Find a forgotten server through Shodan without sending it a packet.", check: (c) => called(c, "legacy", "finding", M) },
  { id: "fresh-eyes", title: "Fresh Eyes", icon: "📅", xp: 25, description: "Check stale index data against the live host before reporting it.", check: (c) => called(c, "staging", "fine", M) },
  { id: "backport-aware", title: "Backport Aware", icon: "🩹", xp: 25, description: "Don't report a CVE matched only from a version string.", check: (c) => called(c, "bastion", "fine", M) },
  { id: "kev-filter", title: "Known Exploited", icon: "🎯", xp: 25, description: "Filter scan results down to bugs attackers are using.", check: (c) => won(c, "kev-first") },
  { id: "triage-lead", title: "Triage Lead", icon: "🥇", xp: 30, description: "Rank findings by business impact.", check: (c) => won(c, "rank-it") },
  { id: "patched-in-time", title: "Patched in Time", icon: "🛡️", xp: 50, description: "Beat the exploit sweep on Patch Tuesday.", check: (c) => won(c, "patch-tuesday") },
  // World 9: Fernhollow.
  { id: "icon-hunter", title: "Icon Hunter", icon: "🖼️", xp: 20, description: "Find a server by the hash of its favicon.", check: (c) => won(c, "face-value") },
  { id: "not-ours", title: "Not Ours", icon: "🎣", xp: 30, description: "Report a lookalike for takedown without scanning it.", check: (c) => called(c, "login", "finding", "fernholow.example") && c.run.scopeBlocks.length === 0 },
  { id: "licensed", title: "Licensed", icon: "🤝", xp: 20, description: "Recognise a partner allowed to use the brand.", check: (c) => called(c, "fernhollow", "fine", "sunreach-travel.example") },
  { id: "lost-and-found", title: "Lost and Found", icon: "🧳", xp: 25, description: "Report a forgotten campaign site and the data it left behind.", check: (c) => won(c, "lost-campaign") },
  { id: "signed-fingerprint", title: "Signed Fingerprint", icon: "🔏", xp: 25, description: "Find a forgotten domain by the organisation name in its certificate.", check: (c) => called(c, "mq", "finding", "fhtravel.example") },
  { id: "copycat-catcher", title: "Copycat Catcher", icon: "🕵️", xp: 50, description: "Beat the access broker in Copycat Season.", check: (c) => won(c, "copycat-season") },
  // World 10: Lanternfield.
  { id: "guest-list", title: "Guest List", icon: "📋", xp: 20, description: "List every third-party domain your pages load code from.", check: (c) => won(c, "guest-list") },
  { id: "lapsed", title: "Nobody Home", icon: "🏚️", xp: 30, description: "Catch a script loaded from a domain anyone could register.", check: (c) => called(c, "static", "finding", "seatmapper.example") },
  { id: "changed-hands", title: "Changed Hands", icon: "🏷️", xp: 30, description: "Spot a library whose domain was sold to someone new.", check: (c) => called(c, "cdn", "finding", "shimkit.example") },
  { id: "card-guard", title: "Card Guard", icon: "💳", xp: 25, description: "Find the scripts on a payment page that nobody approved.", check: (c) => won(c, "checkout") },
  { id: "retest", title: "Trust, Then Retest", icon: "🔁", xp: 25, description: "Reopen a fix that only fixed half the problem.", check: (c) => called(c, "tickets", "finding", "lanternfield.example") },
  { id: "drop-catch", title: "Beat the Drop", icon: "⏱️", xp: 50, description: "Beat the drop-catcher and the skimmer in Drop Catch.", check: (c) => won(c, "drop-catch") },
  // World 11: Hollowmere.
  { id: "unpacked", title: "Unpacked", icon: "📦", xp: 20, description: "Find a server that only an app knows about.", check: (c) => c.run.apps.some((h) => isShadow(c.world, h)) },
  { id: "spec-reader", title: "Spec Reader", icon: "📑", xp: 25, description: "Tell a public API spec from a staging one full of admin endpoints.", check: (c) => won(c, "read-the-docs") },
  { id: "version-drift", title: "Version Drift", icon: "🕰️", xp: 30, description: "Catch an old API version still handing out customer data.", check: (c) => called(c, "legacy-api", "finding", "hollowmere.example") },
  { id: "secret-not-publishable", title: "Wrong Key", icon: "🗝️", xp: 25, description: "Pick the secret key out of an app's keys, and leave the publishable one.", check: (c) => won(c, "keys-in-the-box") },
  { id: "other-app", title: "The Other App", icon: "📱", xp: 25, description: "Find an app the security team didn't know about.", check: (c) => called(c, "drivers-api", "finding", "hollowmere.example") },
  { id: "lunch-rush", title: "Lunch Rush", icon: "🍱", xp: 50, description: "Beat the APK mirror crowd in Lunch Rush.", check: (c) => won(c, "lunch-rush") },
  // World 12: Quillmoor.
  { id: "dot-git", title: "Dot Git", icon: "🗂️", xp: 20, description: "Find a website serving its .git folder.", check: (c) => called(c, "www", "finding", "quillmoor.example") },
  { id: "pwn-request", title: "Pwn Request", icon: "🪤", xp: 25, description: "Find a workflow that runs strangers' pull requests with the repository's secrets.", check: (c) => (c.run.audits["quillmoor/sdk-python"] ?? []).includes("dangerous-triggers") },
  { id: "left-open", title: "Left Open", icon: "🏗️", xp: 30, description: "Catch a build server on the internet with a KEV-listed bug.", check: (c) => called(c, "ci", "finding", "quillmoor.example") },
  { id: "double-decode", title: "Double Decode", icon: "🧅", xp: 25, description: "Decode the secrets a compromised action dumped into a public log.", check: (c) => won(c, "changed-files") },
  { id: "name-squat", title: "Name Squat", icon: "🪧", xp: 25, description: "Find a package name a stranger could publish into your build.", check: (c) => won(c, "name-squat") },
  { id: "release-day", title: "Release Day", icon: "🚀", xp: 50, description: "Beat the crawler in Release Day.", check: (c) => won(c, "release-day") },
  // World 13: Saltmere.
  { id: "anyone-home", title: "Anyone Home?", icon: "🚪", xp: 25, description: "Find a Kubernetes cluster that answers strangers.", check: (c) => called(c, "k8s-dev", "finding", "saltmere.example") },
  { id: "not-encryption", title: "Not Encryption", icon: "🔓", xp: 25, description: "Decode a password out of a Kubernetes secret.", check: (c) => won(c, "read-the-secrets") },
  { id: "open-registry", title: "Pull Request", icon: "🐳", xp: 25, description: "Read a token out of an image in an open registry.", check: (c) => called(c, "registry", "finding", "saltmere.example") },
  { id: "old-tags", title: "Old Tags", icon: "📼", xp: 25, description: "Find a secret that lives on in an old image tag.", check: (c) => won(c, "old-tags") },
  { id: "kubelet", title: "Node Knocker", icon: "🔩", xp: 30, description: "Catch a kubelet that answers anonymous requests.", check: (c) => called(c, "node-3", "finding", "saltmere.example") },
  { id: "scale-out", title: "Scale Out", icon: "☸️", xp: 50, description: "Beat the cryptominer in Scale Out.", check: (c) => won(c, "scale-out") },
  { id: "side-door", title: "Side Door", icon: "🪟", xp: 25, description: "Catch an identity provider that still takes passwords directly.", check: (c) => called(c, "auth-legacy", "finding", "ravensgate.example") },
  { id: "token-reader", title: "Token Reader", icon: "🎟️", xp: 25, description: "Decode an admin token shipped to every browser.", check: (c) => called(c, "agents", "finding", "ravensgate.example") },
  { id: "open-signup", title: "Open Sign-up", icon: "📝", xp: 25, description: "Find an admin app that lets anyone register.", check: (c) => called(c, "claims-admin", "finding", "ravensgate.example") },
  { id: "dangling-redirect", title: "Return to Sender", icon: "↩️", xp: 30, description: "Find an SSO callback on a name anyone could claim.", check: (c) => won(c, "dangling-redirect") },
  { id: "private-key", title: "Private Parts", icon: "🪪", xp: 30, description: "Find a private key published as a public one.", check: (c) => called(c, "id.partners", "finding", "ravensgate.example") },
  { id: "side-doors", title: "Side Doors", icon: "🛂", xp: 50, description: "Beat the access broker in Side Doors.", check: (c) => won(c, "side-doors") },
];

export function achievement(id: string): Achievement | undefined {
  return ACHIEVEMENTS.find((a) => a.id === id);
}
