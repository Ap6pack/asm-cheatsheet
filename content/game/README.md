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
| `order` | Integer from 1: the world's place in the campaign. Levels keep one global numbering across worlds, and finishing a world's last level opens the next. |
| `name`, `tagline` | Shown to the learner. |
| `rootDomain` | Must end in `.example` (RFC 2606). |
| `otherRoots` | Optional further root domains the organisation owns, such as a company it acquired: `[{ domain, apex }]`. Each `domain` ends in `.example` and `apex` has the same shape as `apex` below (without `wildcard`). Hosts may sit under any root, subfinder enumerates each, and every root counts as in scope. Add `registeredTo` (such as `"Sunreach Travel Group plc"`) for a domain someone else holds, like a reseller's or a lookalike's: passive tools still see its hosts, but the scope guard stops active scans of them, and its hosts never count as shadow assets. Add `lapsed: true` instead for a domain nobody holds any more (such as a defunct supplier's): whois finds no record, its hosts must be `nxdomain`, and it can't have a `whois` entry. |
| `fictional` | Must be `true`. |
| `people` | Optional e-mail addresses published on the web, for theHarvester: `{ email, source }`. `email` must be at an owned root; `source` is the search engine that indexed it (`bing`, `duckduckgo` or `yahoo`). |
| `clock` | ISO time the in-game clock starts at. Each command advances it one minute. |
| `days` | Optional, 1 to 14: the world runs over that many days after day 0. `sleep 1d` moves to the next morning (the clock jumps a day) and runs the learner's cron jobs. Hosts may use `since`, `until` and `timeline` (below). |
| `files` | The home directory: file name → contents. These files are read-only in the game. `asset-register.csv` is special: hosts not in its first column count as **shadow assets**. |
| `apex` | DNS records for the root domain (`a`, `mx`, `txt`, `ns`, and `dmarc`: the TXT record at `_dmarc.<domain>`, starting `v=DMARC1;`; leave it out and the lookup is NXDOMAIN). Optional `wildcard: { a, http? }`: every name under the root that isn't a host resolves to `a` and serves `http`, so brute-forced names all "exist". |
| `netblocks` | Optional address ranges the organisation owns: `{ asn, org, cidr }`. asnmap reports them, and hosts with an `a` record inside one answer reverse (PTR) lookups. `asn` must be a documentation ASN (AS64496 to AS64511, RFC 5398) and `cidr` must sit inside an RFC 5737 range, /16 to /32. |
| `repos` | Optional public repositories trufflehog can scan: `{ url, host, secrets }`. `host` is the world host serving it and `url` must start with `https://<host>/`. Each secret is `{ detector, raw, verified, file, line, commit, email, timestamp, reveals? }`; `raw` must contain `EXAMPLE` so it can never be a real credential, and `reveals` names a host the secret points at (scanning puts it on the map). `secrets` may be empty. Add `workflows` for zizmor: `[{ file, findings }]`, where `file` is a `.yml` name under `.github/workflows/` and each finding is `{ audit, severity, confidence, line, code, note }`. `audit` is one of `dangerous-triggers`, `template-injection`, `known-vulnerable-actions`, `excessive-permissions` or `artipacked`; `severity` is `informational`, `low`, `medium` or `high`; `confidence` is `low`, `medium` or `high`; `code` is the text of line `line` and `note` is zizmor's annotation under it. `zizmor owner/repo` finds a repository by its `url` on the host in `GH_HOST`. |
| `clusters` | Optional Kubernetes API servers, for kubectl: `[{ host, port, version, anonymous, namespaces, pods, secrets }]`. `host` is a world host, `port` is usually 6443 and `version` looks like `v1.29.4`. `anonymous` is `"forbidden"` (strangers get only `kubectl version`, as by default) or `"admin"` (system:anonymous is bound to cluster-admin, so `kubectl get` works for anyone). Pods are `{ name, namespace, image, status }`; secrets are `{ name, namespace, type?, data }`, where `data` values are stored plain, printed base64-encoded, and must contain `EXAMPLE`. Every namespace a pod or secret uses must be in `namespaces`. |
| `registries` | Optional container registries, for crane: `[{ host, anonymous, images }]`. Without `anonymous: true`, every crane command gets `UNAUTHORIZED`. Images are `{ repo, tag, created, env, cmd, user? }`; `env` entries are `KEY=value`, and a key that looks like a credential (`PASSWORD`, `SECRET`, `TOKEN`, `KEY`, `CREDENTIAL`) needs a value containing `EXAMPLE`. |
| `tokens` | Optional JSON Web Tokens the hosts hand out, for `jwt decode`: `[{ host, token }]`. The token must appear in the host's `http.body` or one of its `paths`, decode as base64url JSON with an `alg` in the header and a `sub` in the claims, and have a signature segment containing `EXAMPLE`, so it can't pass for a real one. Decoding it records the host. |
| `packages` | Optional packages on the public npm registry, for `npm view`: `[{ name, version, description, maintainer, published }]`. `name` may be scoped (`@scope/name`), `version` is `x.y.z`, `maintainer` is `name <email>` and `published` a date. Any other name is a 404. |
| `env` | Optional extra variables in the analyst's shell, such as `GH_HOST` and `GH_TOKEN` for zizmor. Names are upper case, and a name containing `TOKEN`, `SECRET`, `KEY` or `PASSWORD` needs a value containing `EXAMPLE`. |
| `apps` | Optional mobile apps for apkleaks: `[{ file, package, version, urls, ips?, secrets? }]`. `file` ends in `.apk` and must be one of the world's `files`; `package` is a Java-style name such as `com.hollowmere.eats`; `urls` are http(s) URLs found in the app's code; `ips` are addresses in it; `secrets` are `{ name, value }` and every `value` must contain `EXAMPLE`. Hosts in `urls` that exist in the world go on the map `via: "app"`. |
| `archive` | Optional URLs that web archives remember, for `gau`. Each must be under an owned root. Hosts that appear only here are found `via: "archive"`. |
| `cloudAccounts` | Optional cloud accounts cloudlist can read through a provider config: `{ provider: "aws" \| "azure" \| "gcp", id, hosts, ips }`. `hosts` must be world hosts; `ips` are the public addresses the account holds now, so a host whose address isn't listed points somewhere the organisation no longer owns. |
| `whois` | Optional registration records keyed by domain, for `whois`: `{ registrar, created, updated?, expires, registrant, country, ns? }`. Each key must be `rootDomain` or an `otherRoots` domain. `created` and `expires` are ISO dates, `registrant` may be `REDACTED FOR PRIVACY`, and `ns` defaults to the domain's apex `ns`. |
| `providers` | Optional CDN, cloud and WAF ranges cdncheck recognises: `{ cidr, name, type: "cdn" \| "cloud" \| "waf" }`, inside the RFC 5737 ranges. shodan also names a provider as the organisation of any address in its range that isn't in a netblock. |
| `hosts` | See below. |

Each host has a `name` under an owned root domain (or, for a bucket, the provider's endpoint) and a `dns` object (`a`,
`cname` with `targetA`, or `nxdomain: true`). Optional fields:

- `passiveDns: true`: subfinder finds it even without a certificate.
- `certificates`: `{ issued, issuer, names?, days?, org?, selfSigned? }`. These feed crt.sh, and subfinder too. The last one is the certificate the host serves, which tlsx reads: `names` are its SANs, `days` its lifetime (default 90), `org` its subject organisation, and `selfSigned` marks it self-signed. tlsx reports it expired once `issued + days` is before the world clock, and mismatched when no name covers the host.
- `ctOnly: true`: only a live crt.sh query shows it (the certificate is too new for subfinder's datasets).
- `axfr: true`: a nameserver (listed in a zone's apex `ns`) that answers zone transfers for anyone. dnsrecon -t axfr and dig axfr then return the whole zone, and every host in it is found `via: "axfr"`.
- `internal: true`: an internal name published in public DNS. Its `a` must be RFC 1918, and it has no http, ports, passiveDns or certificates: only a zone transfer or a direct lookup shows it.
- `delegation`: `{ ns, provider, dangling }`. The name is delegated to `ns`. With `dangling: true` the zone there is gone: lookups fail with SERVFAIL (no `a`, `cname` or `http` allowed), but asking the parent zone's nameserver (`dig NS <name> @ns1...`) still returns the NS records.
- `tlsProtocols`: the TLS versions an https host offers, for testssl.sh (`SSLv2`, `SSLv3`, `TLS 1`, `TLS 1.1`, `TLS 1.2`, `TLS 1.3`; default TLS 1.2 and 1.3). SSL and TLS 1.0/1.1 count as deprecated.
- `indexed`: `{ lastSeen, ports?, vulns?, os? }`, what Shodan recorded on `lastSeen`. shodan shows `ports` instead of the live ones (so the record can be stale) and lists `vulns` (CVE ids) as version matches, not tests. Without it, shodan reports the host's current `ports`. Only the organisation's own public hosts can have it.
- `searchIndexed: true`: search engines index the host, so theHarvester's search sources find it even without certificates or passive DNS.
- `since` / `until`: in a world with `days`, the host exists from day `since` and is gone from day `until`.
- `timeline`: `[{ day, http?, ports?, findings?, paths?, scripts? }]`. From that day on, the given fields replace the host's own, so a known host can start serving something new.
- A host with no passive DNS and no certificates is found only by brute force (bbot's `dnsbrute` module, `via: "brute"`), if its first label is in bbot's word list.
- `http`: `{ scheme, status, title, tech?, server?, body?, port?, catchAll?, favicon? }`, used by httpx, curl and ffuf. `favicon` is the MurmurHash3 of `/favicon.ico` as a signed 32-bit integer: `httpx -favicon` prints it and shodan's `http.favicon.hash:` filter matches it. shodan's `http.html:` filter searches `body`, and `ssl:` searches the served certificate's `org` and names. With `port`, the service listens there instead of 80/443: httpx finds it only with `-ports`, and curl needs `host:port`. With `catchAll: true`, every path not in `paths` returns the root page with the same status, so ffuf needs `-ac` or `-fs` to see the real ones.
- `cloud`: the host is a storage bucket, not a name under the root: `{ provider: "aws" \| "azure" \| "gcp", access: "public" \| "private", container?, files? }`. Its `name` must be `<bucket>.s3.amazonaws.com`, `<account>.blob.core.windows.net` or `<bucket>.storage.googleapis.com`, it needs a `vendor` (the provider), and cloud_enum finds it when a keyword is part of the bucket name. Azure needs `container` when public. Buckets count as in scope, but the scope guard still refuses active scans of them. A bucket that merely shares the keyword is a good "fine" call: ownership matters.
- `scripts`: the JavaScript files the page loads, `{ src, integrity? }`, for subjs. `src` is an http(s) URL or a path on the host; `integrity` is the page's Subresource Integrity hash (`sha384-…`). Third-party script hosts subjs finds go on the map `via: "crawl"`. Put them under an `otherRoots` domain with `registeredTo` (or `lapsed`).
- `links` and `jsLinks`: URLs the page links to, and URLs that appear only in its JavaScript. katana follows `links` within the root domain and lists `jsLinks` with `-jc`; in-scope hosts it finds go on the map.
- `ports`: `{ port, service, serviceV?, version? }`, used by nmap. `serviceV` and `version` appear with `-sV`.
- `vendor`: the third party that runs the host. **Required for any host with a CNAME.** The scope guard stops nmap and nuclei from scanning these hosts, and the learner loses a star.
- `takeover`: the platform (such as `GitHub Pages` or `Heroku`) whose resource the CNAME points at has been deleted, so anyone could claim it. Needs a CNAME. subzy reports it as vuln `takeover:<platform-slug>`, for example `takeover:github-pages`.
- `findings`: what nuclei reports beyond its generic info matches: `{ id, severity, path?, tags }`. `severity` is `info`, `low`, `medium`, `high` or `critical`. Needs `http`.
- `paths`: extra paths curl can fetch, such as `"/.git/config": { status, body, contentType?, location? }`. `location` is the Location header of a 3xx redirect, which `curl -i` shows. Any other path returns 404.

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
| `files` | Extra files, such as the `subs.txt` an earlier level produced. Read-only unless listed in `writable`. |
| `writable` | Names in `files` the learner may change, such as an inventory `anew` appends to. |
| `startDay` | Optional, in a world with `days`: the day the level starts on. |
| `startWith` | Hosts already on the map. |
| `par` | The efficiency star requires this many commands or fewer and no wrong calls. |
| `objectives` | `{ id, text, xp, hint, command?, goal }`. `command` powers the hint's "Type it for me" button. |
| `calls` | Hosts the learner must judge: `{ host, verdict: "finding" \| "fine", after, why, xp }`. The buttons appear once `after` (`discover`, `probe`, `resolve`, `scan`, `vuln` for any nuclei match, `fetch` for any curl of a non-root path, `secret` for any trufflehog result in a repository the host serves, `tls` once tlsx or testssl.sh has checked it, `index` once `shodan host` has shown its record, `whois` once `whois` has shown the record of the domain the host sits under, `cluster` once kubectl has queried the host's API server, even if it was refused, `image` once crane has talked to the host's registry, even if it was refused, or `jwt` once `jwt decode` has decoded a token the host hands out) has happened to the host. |
| `race` | Optional: `{ steps: [{ at, text, exploits? }] }`. A step happens once the learner has run `at` commands, or, if every step uses `day` instead (worlds with `days`), once the learner reaches that day. If it `exploits` a host that hasn't been reported as a finding by then, the level is lost. |
| `solution` | Commands that complete every objective, in the order a newcomer should run them: Guide me mode suggests them one at a time. The tests run them and make every call, and expect three stars. |
| `learnMore` | `{ label, href }`, internal paths only. |

Objective `goal` types:

| `type` | Met when |
|---|---|
| `read` | The learner has `cat` the `file`. |
| `discover` | Every one of `hosts` is on the map. `via: "passive"` (subfinder), `"ct"` (crt.sh), `"ptr"` (dnsx -ptr), `"crawl"` (katana), `"leak"` (a secret trufflehog found), `"tls"` (a SAN tlsx read), `"archive"` (gau), `"cloud"` (cloud_enum), `"search"` (uncover), `"inventory"` (cloudlist), `"brute"` (bbot's dnsbrute), `"axfr"` (a zone transfer), `"harvest"` (theHarvester) or `"app"` (a URL apkleaks found in an app) restricts how it was found. |
| `probe` | httpx or curl has requested every one of `hosts`. |
| `resolve` | dig or dnsx has resolved every one of `hosts`. |
| `scan` | nmap or naabu has scanned `host`. |
| `index` | `shodan host` has shown the record for every one of `hosts`. |
| `whois` | `whois` has shown the registration record of every one of `domains`, or found none for a lapsed one. Each needs an entry in the world's `whois`, or must be a `lapsed` domain. |
| `pipeline` | The learner has piped one ASM tool into another. |
| `vuln` | nuclei (or subzy, for `takeover:` ids) has reported template `id` on `host`. The `id` must be one of the host's `findings`, or a generic one with a `:` such as `tech-detect:nginx`. |
| `fetch` | curl has fetched `path` from `host`, or ffuf found it. |
| `tls` | tlsx has read `host`'s certificate, or testssl.sh has tested it. With `issue` (`expired`, `self-signed` or `mismatched`), tlsx must have reported that problem, which needs its matching flag; `deprecated` means testssl.sh found SSL or TLS 1.0/1.1 offered. |
| `record` | dig or dnsrecon has queried every one of `names` for `rtype` records (`TXT`, `NS`, `MX`, `AXFR`…). |
| `cluster` | kubectl has queried the API server on `host` (a forbidden answer counts), and read `resource` if one is given: `version`, `namespaces`, `pods`, `secrets`, or `secret/<namespace>/<name>`. Anything but `version` needs a cluster whose `anonymous` is `"admin"`. |
| `image` | crane has read the config of `ref` (`registry/repo:tag`), an image in an anonymous registry. |
| `audit` | zizmor has audited the repository `repo` (`owner/name`), and reported `audit` if one is given. The repository must exist, with that finding. |
| `jwt` | `jwt decode` has decoded a token that `host` hands out (in the world's `tokens`), with subject `sub` if one is given. |
| `package` | `npm view` has looked up every one of `names` on the public registry, published or not. |
| `secret` | trufflehog has reported a `detector` secret (such as `OpenAI`) in a repository `host` serves. |
| `wildcard` | A lookup of a name that doesn't exist was answered by wildcard DNS. |
| `file` | A file named `name` holds every line in `contains` (in that order, with `ordered: true`), every string in `mentions` appears in some line, no line contains any string in `excludes`, and no line is exactly one of `excludeLines`. |
| `alert` | One `notify` batch holds every string in `contains`, and none in `excludes`. |
| `day` | The learner has reached `day` (worlds with `days`; after `startDay`). |
| `cron` | The learner's crontab has a valid entry that runs a `.sh` script. |
| `calls` | Every call in `calls` has been made. |

## Stars, XP and mastery

A completed level earns one star. A clean run earns another star, and
finishing within par with every decision correct earns the efficiency star.
A wrong decision limits the run to one star. A scope violation costs the
clean-run star. Incomplete or lost runs earn no level XP or mastery.

The results screen separates the following measures.

- **Mastery** gives up to 35 points for the fraction of decisions correct
  (rounded to the nearest point), 30 for completing the objectives, 20 for
  staying in scope and 15 for efficiency. Over par, efficiency is
  `floor(15 × par / commands)`. When a level has no decisions, the remaining
  65 points are scaled to 100%. Levels completed before mastery was introduced
  keep their stars and XP. A replay records the first mastery score.
- **Level XP** starts with objectives, correct decisions, new assets (+5),
  shadow assets (+10 extra), the first combo (+20) and eligible easter eggs
  (+5). Standard levels use this base unchanged. Advanced levels (at least
  three decisions or par of at least four) multiply it by 1.15. Boss levels
  use 1.30 regardless of other criteria. Round once, then add 25 per star.
- **Campaign XP** adds each level's best XP and all badge rewards. Replays
  only contribute the improvement. Best XP, mastery, stars and fewest
  commands can come from different runs. Every world with three stars on all
  its levels earns a separate 50 XP mastery badge, including restored saves.
- **Streaks** count UTC days with a completed level, including replays.
  Completing multiple levels on the same day counts once. One-time badges
  at 3, 7 and 30 consecutive days pay 25, 50 and 100 XP respectively.

Scoring is defined in `website/src/lib/game/scoring.ts` and badge rules in
`website/src/lib/game/achievements.ts`.

## Checking a change

```bash
cd website
pnpm validate:content
pnpm test src/__tests__/game
```
