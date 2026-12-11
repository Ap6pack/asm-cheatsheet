# Shadow Hunt content

Shadow Hunt is the site's attack surface management game, played at `/play`.
This directory holds its data. The game engine is in
`website/src/lib/game/`, and `website/src/lib/content/game.ts` validates
these files: `pnpm validate:content` fails with the file and field named if
something is wrong.

```text
game/
├── worlds/   # One file per fictional organisation: <id>.json
└── levels/   # One file per level: NN-slug.json, numbered 1, 2, 3…
```

## Worlds

A world is everything the simulated tools can see.

| Field | Notes |
|---|---|
| `id` | Matches the file name. |
| `name`, `tagline` | Shown to the learner. |
| `rootDomain` | Must end in `.example` (RFC 2606). |
| `fictional` | Must be `true`. |
| `clock` | ISO time the in-game clock starts at. Each command advances it one minute. |
| `files` | The home directory: file name → contents. These files are read-only in the game. `asset-register.csv` is special: hosts not in its first column count as **shadow assets**. |
| `apex` | DNS records for the root domain (`a`, `mx`, `txt`, `ns`). |
| `hosts` | See below. |

Each host has a `name` under the root domain and a `dns` object (`a`,
`cname` with `targetA`, or `nxdomain: true`). Optional fields:

- `passiveDns: true`: subfinder finds it even without a certificate.
- `certificates`: `{ issued, issuer, names?, days? }`. These feed crt.sh, and subfinder too.
- `ctOnly: true`: only a live crt.sh query shows it (the certificate is too new for subfinder's datasets).
- `http`: `{ scheme, status, title, tech?, server?, body? }`, used by httpx and curl.
- `ports`: `{ port, service, serviceV?, version? }`, used by nmap. `serviceV` and `version` appear with `-sV`.
- `vendor`: the third party that runs the host. **Required for any host with a CNAME.** nmap's scope guard refuses to scan these hosts and the learner loses a star.

All addresses must come from the documentation ranges (RFC 5737:
`192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`). Version numbers and
CVEs mentioned in level text must be accurate. For example, Jenkins 2.426.1 is
affected by CVE-2024-23897, which is in CISA's KEV catalogue.

## Levels

| Field | Notes |
|---|---|
| `slug`, `number` | Must match the file name `NN-slug.json`. |
| `title`, `tagline`, `briefing`, `debrief` | `briefing` and `debrief` support paragraphs, `**bold**` and `` `code` ``. |
| `world` | A world `id`. |
| `tools` | ASM tools the level allows. Shell utilities (cat, grep, sort…) are always available. |
| `unlocks` | Tools this level adds to the learner's collection. Each must also be in `tools`. |
| `files` | Extra read-only files, such as the `subs.txt` an earlier level produced. |
| `startWith` | Hosts already on the map. |
| `par` | Finishing in this many commands or fewer earns the third star. |
| `objectives` | `{ id, text, xp, hint, command?, goal }`. `command` powers the hint's "Type it for me" button. |
| `calls` | Hosts the learner must judge: `{ host, verdict: "finding" \| "fine", after, why, xp }`. The buttons appear once `after` (`discover`, `probe`, `resolve` or `scan`) has happened to the host. |
| `race` | Optional: `{ steps: [{ at, text, exploits? }] }`. A step happens once the learner has run `at` commands. If it `exploits` a host that hasn't been reported as a finding by then, the level is lost. |
| `solution` | Commands that complete every objective. The tests run them and make every call, and expect three stars. |
| `learnMore` | `{ label, href }`, internal paths only. |

Objective `goal` types:

| `type` | Met when |
|---|---|
| `read` | The learner has `cat` the `file`. |
| `discover` | Every one of `hosts` is on the map. `via: "passive"` (subfinder) or `"ct"` (crt.sh) restricts how it was found. |
| `probe` | httpx or curl has requested every one of `hosts`. |
| `resolve` | dig or dnsx has resolved every one of `hosts`. |
| `scan` | nmap has scanned `host`. |
| `pipeline` | The learner has piped one ASM tool into another. |
| `file` | A file named `name` holds every line in `contains`. |
| `calls` | Every call in `calls` has been made. |

## Stars and XP

- ★ Every objective done and every call made.
- ★★ No scope violations and no wrong calls.
- ★★★ No more than `par` commands.

XP comes from objectives, correct calls, each newly revealed host (+5, and
+10 more for a shadow asset), the first pipeline of a level (+20), easter eggs
and 25 per star. Each level keeps its best run's XP, so replaying a level
can't farm XP. Badges are defined in `website/src/lib/game/achievements.ts`.

## Checking a change

```bash
cd website
pnpm validate:content
pnpm test src/__tests__/game
```
