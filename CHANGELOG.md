# Changelog

All notable changes to this project are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Because the site deploys continuously from `main`, changes collect under
**Unreleased** until a version is tagged. The 1.x and 2.x entries record the
project's early history and were never tagged as releases.

## [Unreleased]

### Added
- **Triage labs end with a findings report.** After passing Read Your First Scan or Forty Findings, One Afternoon, learners sort each finding into fix now, fix next, backlog or leave out, write up the urgent ones and add a summary for a manager. They can print the report or save it as a PDF, download it as Markdown or copy it, then compare it with an example. Drafts stay in the browser, and every report says it's a training exercise about a fictional company.
- **The Commands page asks what you want to do.** Pick one of six common tasks, such as finding subdomains or checking for open ports, to see which command to start with, what it gives you and what to do next. Searching in plain words suggests the right task.
- **Guide me mode in Shadow Hunt.** Play without knowing any commands. The game names the next goal, you pick a tool from three described in plain words, and it shows the command, explains it and runs it. Wrong guesses cost nothing, and deciding what's a finding is still up to you. New players start with it; the terminal still works as before, and **Guide on/off** switches at any time.
- **Shadow Hunt scoring.** See a weighted mastery score and a breakdown of XP after a level. Wrong decisions cap the result at one star. Advanced and boss levels earn bonus XP, each perfect world earns a badge, and completed levels count towards daily streaks. Existing records and backups remain usable.
- **Shadow Hunt World 14: Ravensgate Insurance.** Six more levels (79 to 84) about identity and login, at a fictional insurer whose staff and brokers sign in through single sign-on. Learners read each identity provider's OpenID Connect discovery document and find a legacy one that still accepts the password and implicit grants, pull JSON Web Tokens out of a script and a page and decode them with `jwt` (an admin service token valid until 2038 next to a 15-minute guest token), find an admin app with open self-registration while another `/register` redirects to the SSO, pull the redirect URIs out of a login page and find one on a dangling GitHub Pages name with `subzy`, and follow a token's issuer to a JWKS that publishes its private key. The boss level races an access broker. Adds a tool card, six badges and two ranks. Worlds can declare the `tokens` their hosts hand out, levels can use `jwt` goals and calls made `after: "jwt"`, and a path can redirect with a `location` header; see [content/game/](content/game/README.md).
- **Shadow Hunt World 13: Saltmere Analytics.** Six more levels (73 to 78) about containers and Kubernetes, at a fictional freight-data company that runs everything on Kubernetes. With no credentials, learners ask two API servers for their pods with `kubectl` (production says Forbidden, dev answers because system:anonymous is bound to cluster-admin), read and base64-decode a database password from the dev cluster's secrets, list an open registry with `crane` and find a token baked into an image's environment while the production registry asks for credentials, find an SMTP password that was removed from the latest dashboard image but lives on in an old tag, and catch a kubelet on port 10250 that lists its pods to anyone while another answers 401. The boss level races a cryptomining botnet. Adds two tool cards, six badges and two ranks. Worlds can declare Kubernetes `clusters` (with anonymous access, namespaces, pods and secrets) and container `registries` (with images and their config), levels can use `cluster` and `image` goals, and calls can wait for `after: "cluster"` or `after: "image"`; see [content/game/](content/game/README.md).
- **Shadow Hunt World 12: Quillmoor Software.** Six more levels (67 to 72) about where code lives and how it's built, at a fictional company whose SDK thousands of other companies install. Learners find a website serving its `.git` folder with a deploy token in the remote URL, audit GitHub Actions workflows with `zizmor` and find a `pull_request_target` "pwn request" and a template injection, catch Jenkins 2.426.2 on the internet with CVE-2024-23897 (in CISA's KEV catalog), decode the npm publish token that a compromised `tj-actions/changed-files` (CVE-2025-30066) dumped double base64-encoded into a public build log, and use `npm view` to find an unscoped internal package name anyone could publish (dependency confusion), while a scoped one that also 404s is safe. The boss level races a crawler on release day. Adds two tool cards, a `base64` utility, six badges and two ranks. Repositories can declare GitHub Actions `workflows` and their zizmor findings, worlds can declare public npm `packages` and shell `env` variables, levels can use `audit` and `package` goals, and curl no longer adds an empty line after a body that ends in a newline; see [content/game/](content/game/README.md).
- **Shadow Hunt World 11: Hollowmere Eats.** Six more levels (61 to 66) about the attack surface inside mobile apps, at a fictional food-delivery company. Learners unpack the customer app with `apkleaks` and find a staging API no web page links to, list the paths in its OpenAPI spec with `jq 'keys[]'` and find admin and debug endpoints that need no login, compare the current app with a two-year-old version that 7% of customers still run and whose v1 API hands out orders with names and addresses, save the app's secret payment key apart from the publishable one, and follow the website's `assetlinks.json` to a drivers' app the security team didn't know about, whose server exposes a Laravel `.env` file. The boss level races a crowd pulling the app from an APK mirror. Adds a tool card, six badges and two ranks. Worlds can declare `apps` (an APK file with its package, URLs, IPs and secrets), hosts found in an app are found `via: "app"`, and jq supports `keys[]`; see [content/game/](content/game/README.md).
- **Shadow Hunt World 10: Lanternfield Tickets.** Six more levels (55 to 60) about the third-party code a site loads, at a fictional ticket seller whose pages run JavaScript from five other companies. Learners list every script on three sites with `subjs` and cut the list down to the third-party domains, find with `whois` and `dig` that the seat-map supplier's domain has lapsed so anyone could register it, read a library whose domain was sold in January and now loads a hidden second script on phones (modelled on the 2024 polyfill.io attack) next to one pinned with Subresource Integrity, compare the checkout's scripts with its approved list as PCI DSS 4.0 requirement 6.4.3 asks, and retest a "fixed" ticket the next morning to find the script still on one page. The boss level races a drop-catcher and a card skimmer. Adds a tool card, six badges and two ranks. Hosts can declare the `scripts` they load (with `integrity`), timelines can change them, domains can be `lapsed`, whois records can show an `updated` date, and `whois` goals and calls work for lapsed domains; see [content/game/](content/game/README.md).
- **Shadow Hunt World 9: Fernhollow Holidays.** Six more levels (49 to 54) about finding domains an organisation owns but forgot, at a fictional travel company whose marketing agencies registered domains nobody wrote down. Learners hash the company's favicon with `httpx -favicon` and search Shodan with `http.favicon.hash:` to find three unknown domains, then check each with `whois`: one is Fernhollow's forgotten competition site, one is a licensed reseller, and one is a lookalike registered three days earlier to collect sign-ins, which is reported for takedown and never scanned. They enumerate the campaign site and find WordPress with the WP-Automatic plugin vulnerable to CVE-2024-27956 and a public folder of entrant data, search certificates with `ssl:` for an old IT domain running Apache ActiveMQ 5.15.15 (CVE-2023-46604, in CISA's KEV catalog), and pivot on a shared analytics tag with `http.html:` to find a sister brand with its own icon. The boss level races an access broker using the same pivots. Adds a tool card, six badges and two ranks. Worlds can declare favicon hashes, `whois` records and domains `registeredTo` someone else (which the scope guard protects), shodan supports `http.favicon.hash:`, `http.html:` and `ssl:`, nuclei labels network templates, and levels can use `whois` goals and calls made `after: "whois"`; see [content/game/](content/game/README.md).
- **Shadow Hunt World 8: Marrowfield Outfitters.** Six more levels (43 to 48) about prioritising: what to fix first when the scanners find more than a two-person team can fix. Learners search Shodan's index of Marrowfield's address space with `shodan search` and `shodan host` to find an unregistered Windows Server 2008 R2 with Remote Desktop open, learn that an index record can be weeks old by checking a closed Elasticsearch port with `nmap`, tell CVEs matched from an OpenSSH version string apart from a tested `.git/config` exposure, filter nuclei results with an excerpt of CISA's Known Exploited Vulnerabilities catalog (CVE-2024-3400, CVE-2023-4966 and CVE-2023-34362), and rank the exploited findings by business tier with `grep -f`, `sort` and `cut`. The boss level races a Patch Tuesday exploit sweep. Adds a tool card, six badges and two ranks. Worlds can declare what Shodan recorded about a host, levels can check `index` lookups and ordered or `mentions` file goals, and calls can be made `after: "index"`; see [content/game/](content/game/README.md).
- **Shadow Hunt World 7: Wrenfield Borough Council.** Six more levels (37 to 42) about the DNS, mail and people layer of an attack surface, at a fictional town council four weeks before an election. Learners test every nameserver for open zone transfers with `dnsrecon -t axfr` (one old secondary hands over internal names and an unregistered camera recorder), read SPF and DMARC records with `dig` to find which of the council's domains could be used to send fake mail, collect published staff addresses with `theHarvester` and pair them with an Exchange Server 2013 webmail that has had no security updates since April 2023, find an election-results name still delegated to Amazon Route 53 nameservers that no longer hold its zone, and test TLS versions with `testssl.sh` to catch a council-tax payment site still offering TLS 1.0 and 1.1. The boss level races an attacker through all of it. Adds three tool cards, six badges and two ranks. `dig` now supports `axfr`, `@server`, DMARC lookups, a record type before the name, and SERVFAIL for dangling delegations. Worlds can declare open nameservers, internal names, delegations, DMARC records, TLS versions and published addresses, and levels can use a `record` goal; see [content/game/](content/game/README.md).
- **Shadow Hunt World 6: Ashgrove.** Six more levels (31 to 36) about running attack surface management every day instead of once, at a fictional credit union. Time passes in this world: `sleep 1d` moves to the next morning, and hosts appear, disappear and change overnight. Learners build a baseline with `bbot` and see what its passive modules miss (a Jenkins vulnerable to CVE-2024-23897, on CISA's KEV list, found only by brute force), alert on only what's new with `anew` and `notify`, run the pipeline from a script, schedule it with `crontab`, and then track each host's status and title so a known file server that starts listing member statements raises an alert too. The boss level is a week on call against an attacker who moves each morning. Adds three tool cards, `bash`, `sleep`, six badges and two ranks; the HUD shows the day. Worlds can declare `days` and hosts that change by day, and levels can start on a later day and use `alert`, `day` and `cron` goals; see [content/game/](content/game/README.md).
- **Shadow Hunt World 5: Larkspur Health.** Six more levels (25 to 30) about the cloud side of an attack surface, at a fictional telehealth company. Learners find storage buckets by keyword with `cloud_enum`, tell an open patient-database backup from a public website bucket and from a bucket that only shares the name, and prove a file is downloadable with `curl -I` without downloading it. They find servers whose self-signed certificates never reached CT logs by querying search engines with `uncover`: an unauthenticated Kibana and Mirth Connect 4.3.0, which is vulnerable to CVE-2023-43208 (on CISA's KEV list). They fuzz for an exposed Spring Boot Actuator heap dump with `ffuf`, filter a catch-all API with `-ac` to find GraphQL introspection left on, and list a cloud account's real inventory with `cloudlist` to find a Metabase server vulnerable to CVE-2023-38646 and a DNS record pointing at an AWS address the company released. The boss level races a crawler hunting health data. Adds four tool cards, seven badges and three ranks. Worlds can declare cloud storage buckets, cloud-account inventories and catch-all web servers, and self-signed certificates no longer appear in CT-based discovery; see [content/game/](content/game/README.md).
- **Shadow Hunt World 4: Coralpoint & Tidewell.** Six more levels (19 to 24) about the attack surface a company inherits when it buys another. Learners read the Subject Alternative Names on the parent company's certificates with `tlsx -san` to find the acquisition's hosts, sweep for expired and self-signed certificates, pull a forgotten "deprecated" API out of web archives with `gau` and prove it still exports customer data, check dangling CNAMEs on GitHub Pages and Heroku with `subzy`, and port-scan with `naabu -exclude-cdn` to find Redis and Remote Desktop open to the internet without scanning Cloudflare's edge. The boss level races an attacker on the day the deal closes. Adds four tool cards, six badges and three ranks. Worlds can own more than one root domain and declare archived URLs, takeover-able hosts and certificate organisations and self-signed certificates; see [content/game/](content/game/README.md).
- **Shadow Hunt World 3: Halcyon Labs.** Six more levels (13 to 18) at a fictional AI start-up. Learners find unlisted servers by permuting known names with `alterx`, read a single-page app's JavaScript with `katana -jc` to find an unauthenticated back-office API, scan a public repository's history with `trufflehog` and tell verified secrets from unverified ones, uncover shadow AI (Ollama answering without authentication on port 11434, and Langflow vulnerable to CVE-2025-3248, which is on CISA's KEV list), and use `cdncheck` to separate Cloudflare addresses from an origin server that bypasses the CDN. The boss level races a scanner hunting exposed AI infrastructure. Adds four tool cards, six badges and three ranks. `httpx -ports` and `curl host:port` now reach services on non-standard ports. Worlds can declare crawlable links, public repositories with example-only secrets, and CDN or cloud address ranges; see [content/game/](content/game/README.md).
- **Shadow Hunt World 2: Kestrel Freight.** Six more levels (7 to 12) about running attack surface management continuously at a fictional logistics company. Learners keep only tonight's new subdomains with `anew`, filter `nuclei` results by severity, find forgotten servers from the company's address space with `asnmap`, `mapcidr` and `dnsx -ptr`, confirm scanner findings by fetching the flagged file with `curl`, and filter wildcard DNS out of a brute-force. The boss level races a botnet spraying known exploited vulnerabilities (CVE-2024-21887, CVE-2022-26134 and CVE-2023-22527) across the range. Adds four tool cards, seven badges, three ranks above Shadow Hunter and a hub grouped by world. On busy maps, alternate hosts sit on an inner ring and side labels sit beside their node, so 15 hosts stay readable. Worlds can now declare netblocks, wildcard DNS, scanner findings and extra web paths, and levels can mark files as writable; see [content/game/](content/game/README.md).
- **Shadow Hunt, an attack surface management game at [/play](https://asm-cheatsheet.vercel.app/play).** You type real recon commands (subfinder, httpx, dig, dnsx, nmap, curl with crt.sh, jq) into a simulated terminal and map the attack surface of Bramblebean Coffee, a fictional company. Hosts you find light up on a map. You judge each one as a finding or fine, and a scope guard stops port scans of hosts that vendors run. World 1 has six short levels that unlock a tool card each, and ends with a race against an attacker. Levels award XP, ranks, one to three stars and 15 badges, and keep a daily streak. Everything runs in the browser: the shell, its pipes and redirects, and the tools are simulated in `website/src/lib/game/`, and progress is kept in `localStorage`. Levels are authored as JSON in [content/game/](content/game/README.md), and the tests play every level's solution to prove it can still be won with three stars.

### Changed
- **Each command on the Commands page has its own copy button** and a plain-text note above it. Copying leaves out trailing `# notes`, which break a command pasted at a zsh prompt. Searching shows just the commands that match, and the page now fits a phone screen.
- **The home page starts with a choice: Play the game or Learn the skills.** It also says in plain words what attack surface management is for. The labs follow just below.
- **The homepage and Shadow Hunt pages describe the game as it is now**, not as six levels, and each level's briefing names its own fictional company.
- **Professionalised the repository's documentation and tooling.** Rewrote the README around what the project is and how to develop it. Rewrote CONTRIBUTING with a real setup, review and testing process. Added [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [SUPPORT.md](SUPPORT.md), `CODEOWNERS`, `.editorconfig`, `.gitattributes` and `.nvmrc`.
- **Hardened CI.** Workflows now run with read-only permissions, cancel superseded runs and have timeouts, and they take the Node.js version from `.nvmrc`. Added a [CodeQL](.github/workflows/codeql.yml) workflow for TypeScript, Python and GitHub Actions.
- **`tsx` is now a pinned dev dependency** instead of being fetched by `npx` on every build. Added `pnpm generate`.
- **The search index and sitemap are no longer committed.** They are build output, regenerated by `predev` and `prebuild`.
- **Commands match the tools as they ship in December 2026.** Every script, workflow, scenario, lab and quiz now uses Amass 5, where `enum` collects and `amass subs` reads results back. gowitness commands use version 3's `gowitness scan` syntax, S3Scanner uses version 3's flags, and Pacu installs from PyPI. Each change was checked against the tool's source.
- **Rewrote the modern tooling page as [Tooling Changes and Migrations](content/resources/modern_tools_update.md):** current releases, the breaking changes in Amass 5, Nuclei 3 and gowitness 3, retired tools and their replacements, and how the attack surface itself is changing.
- **Rewrote the CI/CD templates.** All three ran a container image that doesn't exist. They now install pinned tool versions, scan only the domains in a committed scope file on a schedule, compare each run with the last, and report new subdomains and critical or high nuclei findings. The GitHub template no longer runs scans on pull requests.
- **Rewrote [Advanced Techniques](content/quick-reference/advanced-techniques.md)** around working within rate limits and WAFs, finding origins exposed behind a CDN, tracking asset history in SQLite, building inventory from cloud APIs, and rule-based prioritisation.
- **Corrected the legal section of [Security Considerations](content/resources/security_considerations.md).** It now describes the CFAA, the Justice Department's 2022 policy, the Computer Misuse Act, Directive 2013/40/EU, NIS2 and the Cyber Resilience Act accurately. The disclosure timeline cites CERT/CC's and Project Zero's real defaults, and the NIST section maps to CSF 2.0.
- **Tool configs use current formats:** [amass_config.yaml](content/automation/tool-configs/amass_config.yaml) and [amass_datasources.yaml](content/automation/tool-configs/amass_datasources.yaml) for Amass 5, a [Nuclei config](content/automation/tool-configs/nuclei_config.yaml) with only valid v3 keys, and [nmap_profiles.sh](content/automation/tool-configs/nmap_profiles.sh), Nmap profiles as shell functions.
- **Headings no longer carry emoji, and the content parsers no longer depend on them.** Workflow difficulty now comes from a `**Difficulty:**` line.
- **Example scripts pass shellcheck and ruff.**
- **Production analytics moved from Plausible to Umami Cloud.** Both are cookieless and collect no personal data. The README now has an [Analytics](README.md#analytics) section that covers setting up either provider, the custom events the site sends, and excluding your own visits.

### Removed
- `IMPLEMENTATION_STRATEGY.md` and `IMPLEMENTATION_GUIDE.md`, planning documents that described work long since done and a Docker image that never existed. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) documents the system as it actually is.
- `CONTRIBUTORS.md` and the contact details, events, recognition tiers and community channels in the old contributing guide that never existed. Contributors are credited in the git history and on GitHub's [contributors page](https://github.com/Ap6pack/asm-cheatsheet/graphs/contributors).
- The `start` script, which cannot serve a static export.
- Evasion guidance that contradicted the site's own rules on authorised testing: proxy rotation, Tor, randomised user agents, "WAF bypass" headers and Nmap evasion options.
- Fixed dollar ranges that generated M&A reports printed whatever the findings, and the payload list in the generated bug bounty report.
- Cheat sheet entries for httprobe and Aquatone (no release since 2019), and the Bucket Stream section.

### Added
- **[ASM Fundamentals](content/resources/asm_fundamentals.md)**, a reference page covering the six ASM components, ASM compared with vulnerability management, EASM, CAASM and Gartner's CTEM cycle, and a glossary. Module 1 now links to it.
- **Headline figures on real-incident lab cards.** A real-incident lab can now lead its card with one number, such as **106M** people affected (Capital One, from [its disclosure](https://www.capitalone.com/digital/facts2019/), now linked from the lab) or **5** customer datasets accessed (Hugging Face). The number must be stated in a source the lab already cites. The validator rejects a `figure` on a fictional lab and one whose `sourceUrl` the lab does not cite, and each figure carries the source's own wording in `quote`. Codecov's post-mortem states no number, so its card takes **108** windows of tampering from [Codecov's security update](https://about.codecov.io/security-update/), now linked from the lab. Documented in [content/labs/README.md](content/labs/README.md).
- **Labs can cite more than one source.** An optional `additionalSources` list sits under a lab's main `source`, and the lab page shows it as "Also cited". A headline figure may come from any of them. Capital One, Zeabur and Codecov now list the further sources their claims rest on. Documented in [content/labs/README.md](content/labs/README.md).
- **Triage labs — a second lab interaction model.** Every lab so far was an incident replay, so a learner who finished them had watched-and-defended four times and never practised the skill discovery tooling doesn't teach: *reading output and deciding what matters*. A triage lab shows realistic tool output in tabbed evidence panels and asks the calls a real assessment demands, with the evidence staying on screen while you answer.
  - **[Read Your First Scan](content/labs/triage-first-scan.json)** (beginner) — subfinder, httpx, and nmap output against a fictional company. Find the forgotten debug payments host, tell a finding from a working 401, and pick the discovery technique that would have caught it.
  - **[Forty Findings, One Afternoon](content/labs/triage-prioritize-findings.json)** (intermediate) — cross-reference scanner output, an exploitation feed, and an asset inventory to build a defensible priority order. The "critical" is on a decommissioned host; the "high" is under active exploitation.
  - Labs are now a discriminated union on `kind` (`incident-replay` | `triage`). Files without a `kind` default to `incident-replay`, so existing content works unchanged. Both kinds are schema-validated in CI and documented in [content/labs/README.md](content/labs/README.md).
- **Two new incident-replay labs**, both with Break-the-Chain defender challenges:
  - **[One Misconfigured Firewall to 106 Million People](content/labs/capital-one-ssrf-2019.json)** — the 2019 Capital One breach, sourced to [DOJ court records](https://www.justice.gov/usao-wdwa/united-states-v-paige-thompson). A misconfigured firewall and a role with permissions broader than intended, now also sourced to Capital One, Amazon, the Ninth Circuit and the OCC.
  - **[A Credential in a Docker Image](content/labs/codecov-bash-uploader-2021.json)** — the 2021 Codecov Bash Uploader supply-chain compromise, sourced to [Codecov's published post-mortem](https://about.codecov.io/apr-2021-post-mortem/). Shows how a leaked build credential compromises every downstream consumer.
- **Event-counted replays.** Action telemetry is now optional in the lab schema. Labs built from incidents whose responders published per-phase action counts still show "attacker actions"; labs built from the public record alone count timeline steps instead — so a replay never implies forensic precision its sources don't support. The validator enforces all-or-nothing and rejects `totalActions` without phase totals.
- **Open Graph image and per-page metadata.** A statically-generated 1200×630 OG image plus `generateMetadata` on every route — previously 7 of 17 pages (including the homepage and *every* detail route, ~40 generated pages) shared one generic title, and social shares rendered a blank card with a `localhost` image URL.
- **Optional privacy-respecting analytics.** Cookieless Plausible or Umami, entirely env-gated and **off by default** — self-hosted builds and local development send nothing. Documented in [website/.env.example](website/.env.example).
- **[SECURITY.md](SECURITY.md)** — a disclosure policy with scope, response targets, and safe-testing guidance. A project that teaches responsible disclosure previously had no channel to receive it.
- **[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)** — Contributor Covenant 2.1 with security-specific expectations around authorization boundaries.
- **[Dependabot](.github/dependabot.yml)** — grouped weekly npm updates and monthly GitHub Actions updates, so advisory backlogs don't accumulate again.
- **Bookmarks across all content types.** The store already supported tools, workflows, and scenarios but only commands had a button; bookmarking now works on tools, workflows, scenarios, and labs.
- **[Modern ASM Toolchain](content/tools/modern_tools.md)** — 15 newly documented tools covering the stack most external ASM work actually runs on today: **nuclei**, **httpx**, **katana**, **naabu**, **dnsx**, **tlsx**, **asnmap**, **ffuf**, **gau**, **TruffleHog**, **Gitleaks**, **BBOT**, **uncover**, **notify**, and **cloudlist** — each with purpose, install, usage, and pipeline examples, plus an end-to-end assessment script. Tool coverage went from 11 to 26.
- **Maintenance status on every tool.** A `**Status:**` field distinguishes actively-maintained tools from legacy ones, surfaced as a badge on tool cards and detail pages, with an explanatory callout on legacy tools (Recon-ng and Fierce) pointing at modern replacements.
- **Rewrote [Integrating Threat Intelligence](content/guides/integrating_threat_intel.md)** from a 24-line outline into a full guide — CISA KEV/EPSS-first prioritization, a normalize → correlate → score → act pipeline, a working KEV cross-reference script, a transparent risk-scoring formula, and operational cautions. It is Module 9's primary resource.
- **Reference section (`/reference`)** — 11 long-form pages that previously existed in the repo but were invisible on the website (~4,600 lines), including Getting Started, Security/Legal & Ethical Considerations, Advanced Techniques, Docker Quickstart, Change Tracking, Screenshot Tools, Modern Tooling, Automation Scripts, and the Reading List. Published via an authored manifest ([content/reference-pages.json](content/reference-pages.json)) rather than inferred from prose, and validated in CI.

- **Interactive Labs — Incident Replays**
  - **"Break the Chain" defender challenge** — the flagship lab's headline mode. Instead of watching the intrusion win, you deploy a budgeted set of defensive controls (each mapped to the step it neutralizes); running the intrusion severs the attack chain at your earliest control, contains the blast radius, and grades how early you stopped it (A+ → F). Teaches which control kills which step and where the high-leverage chokepoints are. Watch mode remains available via a mode toggle.
  - **A new `/labs` section** where an intrusion plays back at machine speed: a scrubber and speed controls drive a playhead across the timeline, the attack-chain graph ignites one trust boundary at a time, phase-activity bars fill, and stat tiles (actions replayed, active phase, blast radius) update live. Respects `prefers-reduced-motion`.
  - **Flagship lab: "Anatomy of a Frontier-Lab Agent Intrusion"** — an educational reconstruction of the publicly-reported July 2026 incident ([Hugging Face write-up](https://huggingface.co/blog/agent-intrusion-technical-timeline)), ~17,600 reconstructed actions across two stages and nine phases, with source attribution and a disclaimer.
  - **Fictional training lab: "Shadow IT to Customer Data at Northwind"** — a non-sensitive template showing how a single forgotten subdomain chains to a breach.
  - **Labs are contributor-authorable JSON** ([content/labs/](content/labs/), with a [format guide](content/labs/README.md)), schema-validated in CI — including a check that each phase's per-event action counts sum to its declared total.
  - Labs are indexed for search, added to the sitemap, and surfaced on the homepage and sidebar.

- **Learning Platform Modernization**
  - **Module knowledge-check quizzes** - All 12 learning modules now end with an interactive quiz (60 questions total, defined in [content/quizzes/](content/quizzes/)) with explanations, pass tracking, and retakes
  - **[content/quizzes/README.md](content/quizzes/README.md)** - Contributor guide for the quiz JSON format, schema-validated in CI
  - **Content validation script** (`pnpm validate:content`) - CI now fails loudly when content edits break module, quiz, workflow, scenario, or search-index parsing
  - **FlexSearch-powered site search** - Cmd+K search now uses an indexed engine with prefix matching and weighted field ranking instead of naive substring matching
  - **"Edit this page on GitHub" links** on learning modules and guides to lower the barrier to contribution
  - **GitHub issue templates and a pull request template** for bug reports and content suggestions
  - **E2E tests in CI** - Playwright suite (including new quiz coverage) now runs on every push and pull request

- **CI/CD Pipeline Templates**
  - **[automation/ci-cd-templates/github-actions/asm-workflow.yml](content/automation/ci-cd-templates/github-actions/asm-workflow.yml)** - Scheduled monitoring with GitHub Actions
  - **[automation/ci-cd-templates/gitlab/.gitlab-ci.yml](content/automation/ci-cd-templates/gitlab/.gitlab-ci.yml)** - Scheduled monitoring with GitLab CI/CD
  - **[automation/ci-cd-templates/jenkins/Jenkinsfile](content/automation/ci-cd-templates/jenkins/Jenkinsfile)** - Scheduled monitoring with Jenkins

- **API Integration Library**
  - **[automation/api-integration/shodan_api.py](content/automation/api-integration/shodan_api.py)** - Shodan API integration for organization/domain/network searches and vulnerability detection
  - **[automation/api-integration/virustotal_api.py](content/automation/api-integration/virustotal_api.py)** - VirusTotal API integration for reputation checking (domains, IPs, URLs, file hashes)
  - **[automation/api-integration/github_api.py](content/automation/api-integration/github_api.py)** - GitHub API integration for finding exposed credentials and security misconfigurations
  - **[automation/api-integration/notifications.py](content/automation/api-integration/notifications.py)** - Multi-channel notification system supporting Slack, Teams, Email, and Discord

- **Tool Configuration Library**
  - An Amass configuration (`amass_config.ini`, since replaced by the Amass 5 YAML files)
  - **[automation/tool-configs/nuclei_config.yaml](content/automation/tool-configs/nuclei_config.yaml)** - Nuclei configuration with template selection and rate limiting
  - Nmap scan profiles (`nmap_profiles.conf`, since replaced by [nmap_profiles.sh](content/automation/tool-configs/nmap_profiles.sh))

- **Quick Reference Materials**
  - **[quick-reference/](content/quick-reference/)** - Quick Reference Hub for immediate lookup (get what you need in 30 seconds or less)
  - **[quick-reference/README.md](content/quick-reference/README.md)** - Navigation hub with quick access to commands, one-liners, and tool matrices
  - **[quick-reference/scenario-cards.md](content/quick-reference/scenario-cards.md)** - Scenario-based command cards for incident response, M&A due diligence, bug bounty, and compliance
  - **[quick-reference/advanced-techniques.md](content/quick-reference/advanced-techniques.md)** - Techniques for running ASM at scale
  - **[quick-reference/docker-quickstart.md](content/quick-reference/docker-quickstart.md)** - Docker-based instant deployment with zero-installation ASM toolkit

- **Documentation Enhancements**
  - **[resources/reading_list.md](content/resources/reading_list.md)** - Curated collection of books covering reconnaissance, OSINT, automation, threat intelligence, and vulnerability management

### Security
- **Reduced dependency advisories from 63 to 15** (eliminating the 1 critical and 27 of 35 highs) by updating Next.js and Vitest to patched releases and pinning patched versions of transitive build-toolchain packages. The deployed site is a static export, so the Next.js *server* advisories never affected it at runtime — this is build-pipeline supply-chain hygiene, now maintained automatically by Dependabot.

### Fixed
- **Clicking a host in Shadow Hunt could seem to do nothing.** Clicking a `?` now explains that the host hasn't been found yet, levels without tools for a closer look no longer say "Find out more" above an empty space, and on a phone the page scrolls to the host's details.
- **Seven reading list links pointed at the wrong ISBN**, one of them at a different book.
- **The end-of-life software check flagged every Apache 2.4 and nginx 1.x server as outdated.** It now matches only versions past end of life.
- **The Capital One lab claimed more than its sources say.** The DOJ record never names SSRF, the metadata service or IMDSv1. The lab now also cites [Amazon's letter to Senator Wyden](https://www.wyden.senate.gov/download/081319-amazon-letter-to-sen-wyden-re-consumer-data), which says it believes an SSRF was used through a firewall misconfigured at the application layer, with permissions likely broader than intended. No source says how the firewall role's credentials were obtained, so the metadata-service step is now labelled as an assumption. The cryptomining step is removed: the indictment charges it against other victims, not Capital One. "700+ buckets synced" becomes a list of more than 700 folders or buckets with data copied from some of them. The first access attempt moves to 12 March, as Capital One's logs record it. The conviction and the $80 million OCC penalty now cite [the Ninth Circuit](https://cdn.ca9.uscourts.gov/datastore/opinions/2025/03/17/22-30179.pdf) and [the OCC](https://www.occ.gov/news-issuances/news-releases/2020/nr-occ-2020-101.html). The tokenization lesson now says Capital One did tokenize select fields. The title no longer names SSRF as the cause: it was "One SSRF to 106 Million People" and is now "One Misconfigured Firewall to 106 Million People", since Amazon only believes an SSRF was used and calls it not the primary factor.
- **The Hugging Face lab's per-step action counts didn't follow the report's daily volumes.** The phase totals are unchanged, but each day now carries the classified share of the report's daily volume. A new Day 4 step covers the mesh mapping the report dates to 12 July, and the disclaimer says the per-step split is the lab's own. The first step now sits inside the recon window. Also removed or corrected: "SunBlaze-UCB", which the report doesn't mention; "4.5 days inside Hugging Face" (the report says about two and a half); and a lesson saying the volume overwhelmed the first scan (it was the encoding).
- **The Zeabur lab drew the cluster takeover from the wrong place.** Zeabur's report says the attacker entered the Tokyo shared cluster after obtaining AWS root access, so the path now runs from the AWS root user. In Defend mode, removing the root key or isolating tenant traffic now also protects the cluster. The status page that says the incident was contained the same day is now cited, and the job credential and added alerts are worded as the report words them.
- **The Codecov lab claimed more than its sources say.** Two timeline steps were dated 20 and 25 January 2021, which neither Codecov report gives; they now sit on 31 January, the first date the reports give, and the disclaimer says which dates come from Codecov and which only pace the replay. "Thousands" of pipelines, "millions" of builds, a list of credential types attributed to Codecov, and uncited downstream confirmations are replaced with what the reports say, and remediation is moved to 1 April, where Codecov's security update puts it.
- **Site search no longer indexes link addresses.** Guides, labs and reference pages were indexed with each markdown link's address left in the text, so a lab summary read "106 million https://www.capitalone.com/… people". A link now indexes as its text alone. URLs written out as text, such as in commands, are still indexed.
- **Tool docs silently lost their usage examples.** The extractor matched usage headings against a hardcoded allowlist of names, so any doc using a different heading extracted zero examples (Fierce shipped with none). It now matches on heading shape.
- **`/commands` showed mis-parsed sections as tools.** Policy and checklist sections ("Before You Scan — MANDATORY CHECKLIST", "Safe Practice Targets", "Incident Response") were extracted as if they were tools. Commands are now classified as `tool` or `technique`, and non-command policy sections are excluded (they live on the security-considerations reference page instead).
- **Every command lacked a description.** All 28 entries now carry an authored description, and the commands explorer renders it — previously the field was searched but never displayed.
- **Cloud tools were mis-categorised.** Tools documented as H2 headings took their own name as their category (`CloudEnum → CloudEnum`), breaking grouping and filtering on `/tools`. They now use a per-file default category.
- **Learning-module resources ejected learners to raw GitHub.** 12 of 27 resource links left the site mid-lesson — including two guides that already had site pages. All 27 now resolve to on-site routes.
- **Six broken internal content links** in the Quick Reference hub and a stale `GETTING_STARTED.md` path.
- **Workflow and scenario completion tracking** - Completing the final step/phase now records completion; the dashboard previously always showed 0 completed
- **Dashboard "modules completed" metric** - Now counts modules whose quiz was passed instead of modules with any checkbox ticked
- **Guides missing from search and sitemap** - Guides are now indexed for search and included in sitemap.xml
- **Guide pages broke on Vercel builds** - Guide routes now use the shared content loader, which resolves the content directory in all deploy environments
- **Hardcoded site URL** - Sitemap generation respects `NEXT_PUBLIC_SITE_URL`

## [2.1.0] - 2025-06-01

### Security Enhancements
- **[resources/command_cheatsheet.md](content/resources/command_cheatsheet.md)** - Added critical security warnings and authorization requirements
- **[examples/practical_workflows.md](content/examples/practical_workflows.md)** - Enhanced with mandatory authorization verification and error handling
- **[getting-started.md](content/getting-started.md)** - Strengthened safety messaging and legal compliance guidance
- **[scripts/basic_asm_scan.sh](content/scripts/basic_asm_scan.sh)** - Added legal warnings and interactive authorization checks

### Added
- **IMPLEMENTATION_STRATEGY.md** (since removed) - Comprehensive strategic roadmap for expanding the ASM cheatsheet into a three-tiered resource
- Comprehensive authorization verification prompts across all scanning tools and workflows
- Legal warning messages displayed before any scanning activities
- Rate limiting examples and respectful scanning practices throughout documentation
- Safe practice targets for learning (scanme.nmap.org, testphp.vulnweb.com, etc.)
- Enhanced error handling with tool availability checks and installation guidance
- Interactive prompts to prevent accidental unauthorized scanning
- Jurisdiction-specific legal considerations and compliance guidance

### Changed
- **[README.md](README.md)** - Added Project Roadmap section with three-tiered expansion plan, updated planned features, and included new reading list reference
- **Command examples** - Updated all nmap commands to use respectful timing (-T2 instead of -T4)
- **Rate limiting** - Added rate limiting parameters to httpx and other tools (--rate-limit 10)
- **Scanning practices** - Emphasized passive reconnaissance over active scanning for safety
- **Tool configurations** - Updated all examples to use conservative, respectful settings
- **Workflow procedures** - Enhanced all workflows with proper authorization checks and safety validations

### Security
- Implemented mandatory authorization verification before any scanning activities
- Added comprehensive legal warnings about unauthorized scanning risks
- Enhanced all scanning commands with rate limiting and respectful timing
- Added input validation and error handling to prevent common security issues
- Implemented tool availability checks to prevent execution failures
- Added clear guidance on legal boundaries and responsible disclosure practices
- Enhanced documentation with safe practice environments and authorized test targets

### Improved
- **User Safety** - All tools now include authorization prompts and legal warnings
- **Educational Value** - Enhanced learning materials with proper security practices
- **Legal Compliance** - Comprehensive guidance on authorization requirements and legal implications
- **Error Handling** - Better error messages and graceful failure handling throughout
- **Community Safety** - Clear guidelines to prevent accidental misuse of scanning tools

## [2.0.0] - 2025-06-01

### Added
- **[getting-started.md](content/getting-started.md)** - Complete 30-minute walkthrough from zero to first scan
- **[resources/learning_guide.md](content/resources/learning_guide.md)** - Structured learning pathways with 12 detailed modules
- **[examples/practical_workflows.md](content/examples/practical_workflows.md)** - 6 step-by-step procedures for common ASM scenarios
- **[examples/case_studies.md](content/examples/case_studies.md)** - 6 real-world case studies with quantified business outcomes
- **[resources/security_considerations.md](content/resources/security_considerations.md)** - Comprehensive legal, ethical, and technical security guidelines
- **[resources/modern_tools_update.md](content/resources/modern_tools_update.md)** - 2025 tool updates and alternatives to legacy software
- **[CONTRIBUTING.md](CONTRIBUTING.md)** - Comprehensive community contribution framework
- Difficulty indicators (🟢🟡🔴) throughout all documentation
- Time estimates and prerequisites for all learning materials
- Cross-reference navigation system between all documents
- Community recognition and rewards system
- Regular events schedule (monthly calls, quarterly planning, annual conference)

### Enhanced
- **[README.md](README.md)** - Complete overhaul with clear learning paths and community section
- **CONTRIBUTORS.md** (since removed) - Updated with recognition levels and community engagement
- **[resources/README.md](content/resources/README.md)** - Added learning resources and community sections
- **[scripts/README.md](content/scripts/README.md)** - Enhanced with workflow integration and security best practices
- All existing documentation updated with proper cross-references

### Security
- Added comprehensive rate limiting guidelines for all API interactions
- Implemented legal compliance framework for multiple jurisdictions
- Created responsible disclosure procedures and templates
- Added emergency response procedures for critical vulnerability discovery
- Enhanced operational security (OpSec) guidelines

### Community
- Established contributor recognition levels (Newcomer → Regular → Core → Maintainer)
- Created mentorship program framework
- Defined regular community events and communication channels
- Implemented quality assurance and review processes
- Added code of conduct and governance model

## [1.0.0] - 2025-06-01

### Added
- Initial comprehensive release of ASM Cheat Sheet
- **[README.md](README.md)** - Core project documentation and overview
- **[tools/recon_tools.md](content/tools/recon_tools.md)** - Reconnaissance tools and techniques
- **[tools/screenshots.md](content/tools/screenshots.md)** - Web screenshot tools comparison
- **[tools/cloud_enum_tools.md](content/tools/cloud_enum_tools.md)** - Cloud asset enumeration tools and techniques
- **[scripts/basic_asm_scan.sh](content/scripts/basic_asm_scan.sh)** - Basic ASM automation script
- **[scripts/monitor_changes.py](content/scripts/monitor_changes.py)** - Website change detection and monitoring
- **[guides/building_your_own_asm_stack.md](content/guides/building_your_own_asm_stack.md)** - ASM stack building guide
- **[guides/integrating_threat_intel.md](content/guides/integrating_threat_intel.md)** - Threat intelligence integration guide
- **[examples/change_tracking.md](content/examples/change_tracking.md)** - Change tracking techniques and examples
- **[examples/github_leak_queries.md](content/examples/github_leak_queries.md)** - GitHub search queries for finding exposed credentials
- **[resources/README.md](content/resources/README.md)** - Reference materials and external resources
- **[resources/command_cheatsheet.md](content/resources/command_cheatsheet.md)** - Quick command reference
- Basic project structure and organization
- Initial tool recommendations and usage examples
- Core ASM concepts and terminology

### Security
- Basic security considerations and warnings
- Initial responsible disclosure guidelines
- Rate limiting recommendations
