<div align="center">

# ASM Cheatsheet

**A hands-on training site for Attack Surface Management: learn the tooling, then practise the judgement.**

[![CI](https://github.com/Ap6pack/asm-cheatsheet/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Ap6pack/asm-cheatsheet/actions/workflows/ci.yml)
[![CodeQL](https://github.com/Ap6pack/asm-cheatsheet/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/Ap6pack/asm-cheatsheet/actions/workflows/codeql.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Website](https://img.shields.io/badge/site-asm--cheatsheet.vercel.app-black)](https://asm-cheatsheet.vercel.app/?utm_source=github&utm_medium=readme)

[**Open the site**](https://asm-cheatsheet.vercel.app/?utm_source=github&utm_medium=readme) ·
[Labs](https://asm-cheatsheet.vercel.app/labs?utm_source=github&utm_medium=readme) ·
[Learning path](https://asm-cheatsheet.vercel.app/learn?utm_source=github&utm_medium=readme) ·
[Contributing](CONTRIBUTING.md) ·
[Security](SECURITY.md)

</div>

---

## Overview

Attack Surface Management (ASM) is the continuous discovery, inventory and
prioritisation of an organisation's internet-facing assets, including the ones
nobody remembers deploying.

Most ASM resources are lists of commands. ASM Cheatsheet covers the commands
too, and adds practice in the harder skill: reading output and deciding what
matters. The site is free, needs no account, and keeps your progress in your
own browser.

| Area | What you get |
|---|---|
| **Shadow Hunt (game)** | Map a fictional company's attack surface by typing real recon commands into a simulated terminal. Earn XP, stars and badges, collect tool cards, and race an attacker to the weak spots. Fourteen worlds of six short levels: World 2 adds nuclei, anew, asnmap and mapcidr, World 3 adds alterx, katana, trufflehog and cdncheck, World 4 adds tlsx, gau, subzy and naabu, World 5 adds cloud_enum, uncover, ffuf and cloudlist, World 6 adds bbot, notify and crontab, with days that pass, World 7 adds dnsrecon, theHarvester and testssl.sh, World 8 adds shodan and prioritising findings with CISA's KEV catalog, and World 9 adds whois and pivoting on favicon hashes, certificates and analytics tags to find forgotten domains, and World 10 adds subjs and the third-party scripts a site loads: lapsed and resold script domains, payment-page script inventories and retesting fixes, and World 11 adds apkleaks and the APIs that mobile apps talk to: staging and legacy API versions, secrets shipped inside apps and apps nobody listed, and World 12 adds zizmor and npm view for code and build pipelines: exposed .git folders, GitHub Actions workflows that run strangers' code, a Jenkins server on the internet, a compromised action that leaked secrets into public logs, and dependency confusion, and World 13 adds kubectl and crane for containers: Kubernetes API servers that answer strangers, readable secrets, open registries with keys baked into images, and open kubelets, and World 14 adds jwt for identity and login: identity providers that still take passwords directly, tokens shipped to every browser, open self-registration, SSO redirects to names anyone can claim, and a JWKS that publishes its private key. |
| **Incident-replay labs** | Real intrusions rebuilt step by step from public sources: Capital One (2019), Codecov (2021), Zeabur and a frontier-lab agent intrusion (2026). You watch the attack, then place controls to break the chain. |
| **Triage labs** | Realistic scanner, inventory and exploitation-feed output. You decide which findings matter and in what order, then write them up as a findings report to print, download or copy. |
| **Learning path** | 12 modules from fundamentals to running an enterprise programme, each ending in a knowledge check. |
| **Reference** | A searchable command reference, guides to 30+ tools with maintenance status, step-by-step workflows, scenario playbooks and case studies. |

> [!IMPORTANT]
> Everything here is for systems you own or are explicitly authorised to test.
> Read [Security Considerations](content/resources/security_considerations.md)
> before running any scan.

## Moving your progress

On the home page, choose **Back up or restore progress**. Use **Export
progress** before changing devices or clearing site data. On another browser,
choose **Import progress** and select the JSON file. The browser reads it
locally and merges learning progress, lab completions, bookmarks and Shadow
Hunt records. Reimporting the same file keeps your best scores and the higher
quiz attempt count. Preferences, authorization acknowledgments and draft triage
reports stay local, so download a report before you change devices.

## Repository layout

```text
.
├── content/            # All learning material, as Markdown and JSON. Source of truth for the site.
│   ├── game/           # Shadow Hunt worlds and levels (JSON, schema-validated)
│   ├── labs/           # Interactive labs (JSON, schema-validated)
│   ├── quizzes/        # Module knowledge checks (JSON, schema-validated)
│   ├── resources/      # Learning path, command reference, security guidance
│   ├── tools/          # Tool guides
│   ├── examples/       # Workflows, case studies, change tracking
│   ├── guides/         # Long-form guides
│   ├── quick-reference/
│   ├── scripts/        # Downloadable automation scripts (Bash, Python)
│   └── automation/     # CI/CD templates, API clients, tool configs
├── website/            # Next.js static site that renders content/
├── docs/               # Architecture and maintainer documentation
└── .github/            # CI, CodeQL, Dependabot, issue and PR templates
```

Content and code are kept apart on purpose. Most contributions only touch
`content/` and never need the application code. See
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how content becomes pages.

## Local development

**Prerequisites:** Node.js 22 (see [`.nvmrc`](.nvmrc)) and pnpm 10.

```bash
git clone https://github.com/Ap6pack/asm-cheatsheet.git
cd asm-cheatsheet/website
pnpm install
pnpm dev          # http://localhost:3000
```

| Command | Purpose |
|---|---|
| `pnpm dev` | Start the dev server (regenerates the search index and sitemap first) |
| `pnpm build` | Build the static site into `website/out/` |
| `pnpm check:budget` | Check compressed HTML, initial JavaScript and search data sizes after building |
| `pnpm validate:content` | Check that every file in `content/` parses and meets its schema |
| `pnpm typecheck` | Run the TypeScript compiler without emitting files |
| `pnpm lint` | Run ESLint |
| `pnpm test` | Run unit and content tests (Vitest) |
| `pnpm test:e2e` | Build and test the static export in Chromium (Playwright) |

Optional settings (site URL, privacy-friendly analytics) are documented in
[`website/.env.example`](website/.env.example). The site works with none of
them set.

## Deployment

Vercel builds the site from `website/`. Every push to `main` deploys to
production, and every pull request gets a preview deployment. The output is
static files with no server code, so rolling back means redeploying an earlier
build.

### Analytics

Analytics are off unless a deployment turns them on, so local development and
self-hosted copies send nothing anywhere. The site supports two cookieless
providers, [Umami](https://umami.is) and [Plausible](https://plausible.io).
Production uses Umami Cloud.

To turn on Umami, set these environment variables for the Production
environment in the Vercel project (**Settings → Environment Variables**):

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_UMAMI_WEBSITE_ID` | The website ID from Umami (**Settings → Websites → Edit**) |
| `NEXT_PUBLIC_UMAMI_HOST` | `https://cloud.umami.is`, or the URL of a self-hosted Umami |

Then redeploy. These values are built into the static files, so a change takes
effect only at the next build.

Set only one provider. If `NEXT_PUBLIC_PLAUSIBLE_DOMAIN` is also set,
Plausible is loaded and Umami is not.

Besides page views, the site sends five custom events: `Code Copied`,
`Game Level Completed`, `Lab Completed`, `Quiz Submitted` and `Result Shared`. Umami records them with
no further setup. Plausible counts an event only after a goal with the same
name is added in its site settings.

To keep your own visits out of the numbers, run this once in the browser
console on the live site, in each browser you use:

```js
localStorage.setItem("umami.disabled", "1")
```

## Tech stack

- **Framework:** Next.js 16 (App Router, static export), React 19, TypeScript
- **Styling:** Tailwind CSS 4, Radix UI primitives
- **Content pipeline:** unified / remark / rehype, Shiki for syntax highlighting
- **Search:** FlexSearch over an index generated at build time
- **State:** Zustand, persisted to `localStorage`. There is no backend.
- **Testing:** Vitest and Testing Library for unit tests, Playwright for end-to-end tests
- **Hosting:** Vercel, built from `main`

## Contributing

Contributions are welcome. The most useful ones are corrections, new labs and
tool guide updates. Start with [CONTRIBUTING.md](CONTRIBUTING.md). It covers
setup, content standards and how review works.

- Questions and ideas: [GitHub Discussions](https://github.com/Ap6pack/asm-cheatsheet/discussions)
- Bugs and content errors: [GitHub Issues](https://github.com/Ap6pack/asm-cheatsheet/issues/new/choose)
- Vulnerabilities in this project: [SECURITY.md](SECURITY.md). Please don't open a public issue.

Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

Released under the [MIT License](LICENSE). The third-party tools documented
here are covered by their own licenses.
