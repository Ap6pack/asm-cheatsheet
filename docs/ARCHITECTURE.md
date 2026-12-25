# Architecture

This document explains how ASM Cheatsheet is put together: where content
lives, how it becomes pages, and what keeps it correct. Read it before making
structural changes to `content/` or `website/`.

## Design principles

1. **Content is the source of truth.** Every module, tool, command, workflow,
   lab and quiz is a Markdown or JSON file in `content/`. The website renders
   that content and adds nothing to it, so the material can also be read
   directly on GitHub.
2. **Static by default.** The site is a fully static export (`output: "export"`).
   There is no server, database or user account.
3. **Private by design.** Learner progress, bookmarks and preferences are
   stored in the browser's `localStorage`. Analytics are optional, cookieless
   and turned off unless configured.
4. **Fail the build, not the reader.** Malformed content stops CI with a
   specific error rather than quietly dropping a page from the site.

## System overview

```text
content/*.md, *.json
        │
        ▼
website/src/lib/content/extractors.ts   ← parse Markdown (remark) and validate JSON
        │
        ▼
website/src/lib/content/loader.ts       ← cached accessors used by pages and scripts
        │
        ├──► website/src/app/**          ← statically generated routes
        ├──► scripts/generate-search-data.ts ─► public/search-data.json, public/sitemap.xml, public/scripts/
        └──► scripts/validate-content.ts ─► CI gate
```

## Content model

| Content type | Source | Route | Extractor |
|---|---|---|---|
| Learning modules | `resources/learning_guide.md` | `/learn/[slug]` | `extractModules` |
| Module quizzes | `quizzes/module-N.json` | rendered on `/learn/module-N` | `extractQuizzes` |
| Commands | `resources/command_cheatsheet.md` | `/commands` | `extractCommands` |
| Tools | `tools/recon_tools.md`, `tools/cloud_enum_tools.md`, `tools/modern_tools.md` | `/tools/[slug]` | `extractTools` |
| Workflows | `examples/practical_workflows.md` | `/workflows/[slug]` | `extractWorkflows` |
| Scenarios | `quick-reference/scenario-cards.md` | `/scenarios/[slug]` | `extractScenarios` |
| Case studies | `examples/case_studies.md` | `/case-studies/[slug]` | `extractCaseStudies` |
| Guides | `guides/*.md` | `/guides/[slug]` | `extractGuides` |
| Labs | `labs/*.json` | `/labs/[slug]` | `extractLabs` |
| Game | `game/worlds/*.json`, `game/levels/NN-slug.json` | `/play`, `/play/[level]` | `extractGameWorlds`, `extractGameLevels` |
| Reference pages | listed in `reference-pages.json` | `/reference/[slug]` | `extractReferencePages` |

Markdown files that hold several items (modules, commands, workflows and so
on) are split on their heading structure. **Changing a heading in one of these
files can change the site's structure**, which is why `pnpm validate:content`
must pass on every content change.

### Labs

Labs are a discriminated union on `kind`:

- `incident-replay` (the default) replays an intrusion timeline. The learner
  then places a limited budget of controls to break the chain.
- `triage` shows tool output in evidence panels and asks the learner to make
  the calls a real assessment requires.

Real-incident labs must cite public sources, and any headline figure must be
quoted from one of those sources. The validator enforces this. The full schema
is documented in [content/labs/README.md](../content/labs/README.md).

### Game (Shadow Hunt)

A **world** describes a fictional organisation's internet-facing estate: DNS
(including wildcard records), certificates, web services, open ports, address
ranges it owns, CDN and cloud ranges, what a vulnerability scanner would
report, links a crawler can follow, public repositories with (example-only)
secrets, URLs web archives remember, further root domains it owns (such as an
acquisition), cloud storage buckets and cloud-account inventories, nameservers that
allow zone transfers, delegated names, mail-authentication records, TLS
versions, published staff addresses, what an internet-wide scanner
recorded (possibly out of date), who registered each domain (including lookalikes and partners' domains the organisation doesn't own, and lapsed domains nobody holds), which scripts each page loads, which hosts a vendor runs, which mobile apps the organisation ships (with the URLs and secrets inside them), what zizmor finds in each repository's GitHub Actions workflows, which packages the public npm registry holds, what each Kubernetes cluster and container registry shows an anonymous user, and which JSON Web Tokens its hosts hand out. A world can also last several **days**: hosts appear,
disappear and change on given days, and `sleep 1d` moves the learner to the
next morning, running any cron jobs they installed. Worlds are played in their `order`.
A **level** names the tools it allows, its objectives, the hosts the learner
must judge and, for each world's final level, the attacker's moves.

The game logic lives in `website/src/lib/game/`, outside React:

- `shell/` parses a small subset of shell syntax (quotes, variables, pipes,
  redirects) and runs commands against a flat, in-memory home directory.
  `runCommand` is pure: it returns the new state rather than changing it.
  Scripts (`bash`), cron jobs and `sleep` run further lines through the same
  executor, up to three levels deep, and tools see the world as it stands on
  the current day (`dayView` in `world.ts`).
- `tools/` simulates each tool against the world, with output modelled on the
  real tool's. Commands also emit **events** (`discover`, `probe`, `resolve`,
  `scan`, `index`, `whois`, `vuln`, `fetch`, `wildcard`, `secret`, `tls`, `record`, `notify`, `scope-block`, `pipeline`, ...).
- `guide.ts` works out the next move for Guide me mode from the level's tested
  `solution`, simulating each step first so finished work is skipped.
- `level.ts` folds those events into a run: what the map shows, which
  objectives are met, calls, XP, stars and the race.

#### Real Linux

On World 1 the player can swap the simulated terminal for a real Linux machine
that runs in the browser tab. [`vm/`](../vm/README.md) builds it. The website's side is in
`src/lib/game/linux/`:

- `spec.ts` describes the level to the machine: DNS, web pages, open ports,
  certificates and files. It also decides which levels offer the machine.
- `machine.ts` runs it, with the emulator [v86](https://github.com/copy/v86).
- `report.ts` turns the machine's account of a command into the same events the
  simulated tools emit, so `level.ts` and `guide.ts` don't know the difference.
- `image.json` names the image version and its hash.

Worlds must use `.example` domains, RFC 5737 addresses and RFC 5398 ASNs, and every host
that CNAMEs to a third party must name its `vendor` so the scope guard can
refuse active scans of it. The guard also refuses hosts under a domain marked `registeredTo` someone else. The schema is in
[content/game/README.md](../content/game/README.md).

### Reference pages

After checking a page for accuracy, set its optional `reviewed` field to
the review month in `YYYY-MM` format. Leave it unset when the date is
unknown. Content validation flags missing dates and reviews at least
12 months old for maintainers. Malformed or future months fail validation.

Long-form Markdown that is not otherwise structured is published by adding an
entry to `content/reference-pages.json`:

```json
{
  "slug": "change-tracking",
  "file": "examples/change_tracking.md",
  "title": "Change Tracking",
  "description": "One sentence used on the index page and in metadata.",
  "category": "Go Deeper",
  "order": 1
}
```

Slugs must be unique and the file must exist. Both rules are checked in CI.

### Links between content files

Authors write ordinary relative links (`../tools/recon_tools.md#amass`).
`website/src/lib/content/markdown.ts` rewrites each link:

- to the matching site route, if the target file is published;
- otherwise to the file on GitHub, so the link still works on the site.

Headings get GitHub-style ids, so in-page anchors work the same in both places.

## Website

| Path | Responsibility |
|---|---|
| `src/app/` | Routes (Next.js App Router). Every dynamic route uses `generateStaticParams` and `generateMetadata`. |
| `src/app/og/` | Open Graph images, generated at build time |
| `src/components/` | UI, grouped by feature (`labs/`, `learning/`, `search/`, ...) and shared primitives (`ui/`) |
| `src/lib/content/` | Parsing, validation, link rewriting and the search index |
| `src/lib/labs/` | Replay and Break-the-Chain simulation logic, kept separate from React |
| `src/lib/game/` | Shadow Hunt: the simulated shell and tools, level rules, badges and sound |
| `src/lib/stores/` | Zustand stores persisted to `localStorage` (progress, bookmarks, preferences, game) |
| `public/sw.js` | Service worker that serves an offline fallback |

### Generated files

The `predev` and `prebuild` scripts run `scripts/generate-search-data.ts`,
which writes the following files. They are not committed:

- `public/search-data.json`, the client-side search index
- `public/sitemap.xml`
- `public/scripts/`, copies of `content/scripts/` served as downloads

They then run `scripts/fetch-linux-image.mjs`, which downloads the Real Linux
image from this repository's releases, checks its hash and unpacks it into
`public/linux/<version>/`. If the download fails, the build carries on and the
game doesn't offer Real Linux. `vercel.json` lets browsers keep those files for
good, because every image has a new version in its path.

## Quality gates

Every push and pull request runs [`.github/workflows/ci.yml`](../.github/workflows/ci.yml):

| Check | Command |
|---|---|
| Type safety | `pnpm typecheck` |
| Lint | `pnpm lint` |
| Content schema and structure | `pnpm validate:content` |
| Unit, component and content tests | `pnpm test` |
| Production build | `pnpm build` |
| End-to-end tests (Chromium) | `pnpm test:e2e` |

Further automation:

- **CodeQL** ([`codeql.yml`](../.github/workflows/codeql.yml)) runs static
  analysis on the TypeScript and the Python automation scripts.
- **Dependabot** ([`dependabot.yml`](../.github/dependabot.yml)) sends grouped
  weekly npm updates and monthly GitHub Actions updates.

## Deployment

Vercel builds the site from `website/` and deploys `main` to production.
Every pull request also gets a preview deployment. Because the output is
static, rolling back means redeploying an earlier build.

The only environment variables are optional. They are listed in
[`website/.env.example`](../website/.env.example). Production sets the two
Umami variables, which load Umami Cloud's cookieless script
(`src/components/layout/analytics.tsx`) and receive the custom events sent by
`src/lib/utils/track.ts`. The
[README](../README.md#analytics) covers setting them up. Because the site is a
static export, these values are fixed at build time: changing them in Vercel
takes a redeploy.

## Progress and offline storage

Progress schema v1 saves the next active step or phase. The v0 migration
advances unfinished cursors that point at a completed item. The dashboard
and runners count unique indices within the current content bounds.
Reordering steps still requires a content-specific migration because
those indices are positional.

The progress, game and bookmark stores listen for changes from other tabs
and refresh before a write if the persisted snapshot changed. Local storage
does not provide transactions across tabs. Simultaneous writes can still
race. Backups have an independent version, validated by
`src/lib/stores/backup.ts` before merging. Keep the import schema in sync
when adding persisted fields.

The production build stamps `out/sw.js` with the Next build ID. The worker
prefers cached production chunks and otherwise checks the network first.
After building, run `pnpm check:budget` to see gzip sizes for the home,
learning and game landing pages and the search index. Measure changes
before raising a limit in `scripts/check-budget.mjs`.
