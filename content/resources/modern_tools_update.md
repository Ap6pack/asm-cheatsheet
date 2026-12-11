# Tooling Changes and Migrations

What has changed in the ASM tool landscape, and how to move existing scripts onto current
releases. For how to use each tool, see [Modern Tools](../tools/modern_tools.md) and
[Reconnaissance Tools](../tools/recon_tools.md).

*Last reviewed: December 2026.* Release numbers below come from each project's package
registry on that date. Check them again before you pin anything.

## Current Releases

| Tool | Latest release | Install |
|---|---|---|
| Amass | v5.1.3 (Oct 2026) | `go install -v github.com/owasp-amass/amass/v5/cmd/amass@latest` |
| subfinder | v2.17.0 (Oct 2026) | `go install -v github.com/projectdiscovery/subfinder/v2/cmd/subfinder@latest` |
| dnsx | v1.3.1 (Aug 2026) | `go install -v github.com/projectdiscovery/dnsx/cmd/dnsx@latest` |
| httpx | v1.13.1 (Dec 2026) | `go install -v github.com/projectdiscovery/httpx/cmd/httpx@latest` |
| naabu | v2.8.0 (Dec 2026) | `go install -v github.com/projectdiscovery/naabu/v2/cmd/naabu@latest` |
| tlsx | v1.5.2 (Dec 2026) | `go install -v github.com/projectdiscovery/tlsx/cmd/tlsx@latest` |
| katana | v1.9.0 (Dec 2026) | `go install -v github.com/projectdiscovery/katana/cmd/katana@latest` |
| nuclei | v3.11.1 (Aug 2026) | `go install -v github.com/projectdiscovery/nuclei/v3/cmd/nuclei@latest` |
| gowitness | 3.x (Oct 2026) | `go install github.com/sensepost/gowitness@latest` |
| ffuf | v2.3.0 (Sep 2026) | `go install github.com/ffuf/ffuf/v2@latest` |
| gobuster | v3.8.2 (Sep 2025) | `go install github.com/OJ/gobuster/v3@latest` |
| TruffleHog | v3.100.1 (Nov 2026) | `go install github.com/trufflesecurity/trufflehog/v3@latest` |
| BBOT | 3.1.0 (Nov 2026) | `pipx install bbot` |
| Prowler | 5.55.0 (Dec 2026) | `pipx install prowler` |
| Trivy | v0.77.0 (Dec 2026) | See the [install guide](https://trivy.dev/latest/getting-started/installation/) |

Several of these releases (Amass, httpx, katana, tlsx) need Go 1.27 to build. Any Go from
1.21 on downloads the toolchain a module asks for, unless your distribution's package sets
`GOTOOLCHAIN=local`. If `go install` reports that it needs a newer Go, install the current
release from [go.dev/dl](https://go.dev/dl/). naabu also needs the libpcap headers
(`sudo apt install libpcap-dev`).

## Breaking Changes

### Amass 4 to 5

Amass 5 keeps everything it finds in an asset database. `amass enum` collects; it no longer
prints results or writes them to a file, and `-o`, `-json`, `-src` and `-ip` are gone from
`enum`. Read results back with `amass subs`.

```bash
# Amass 4
amass enum -passive -d example.com -o subdomains.txt

# Amass 5: enum is passive by default; subs reads the results
amass enum -d example.com -timeout 30
amass subs -names -d example.com -o subdomains.txt

# Names with their IP addresses
amass subs -names -ip -d example.com
```

The INI config file is replaced by two YAML files: `config.yaml` for scope and options, and
`datasources.yaml` for API keys. See
[amass_config.yaml](../automation/tool-configs/amass_config.yaml) and
[amass_datasources.yaml](../automation/tool-configs/amass_datasources.yaml).

### Nuclei 2 to 3

- `-json` is gone. Use `-jsonl` (or `-j`) for JSON Lines output, and `-jsonl-export` to
  write a file alongside normal output.
- Template types that run code or read local files are off by default. Enable them only
  when you need them: `-code`, `-file`, `-headless`, `-dast`.
- Templates update separately from the binary: run `nuclei -ut` before a scheduled scan.

A config file with only valid v3 keys is in
[nuclei_config.yaml](../automation/tool-configs/nuclei_config.yaml).

### gowitness 2 to 3

Every scan now starts with `gowitness scan`, results go to a writer you choose, and
screenshots are JPEG unless you ask for PNG.

| gowitness 2 | gowitness 3 |
|---|---|
| `gowitness single https://example.com` | `gowitness scan single -u https://example.com` |
| `gowitness file -f urls.txt` | `gowitness scan file -f urls.txt --write-db` |
| `gowitness nmap -f scan.xml` | `gowitness scan nmap -f scan.xml --write-db` |
| `--disable-logging` | `--quiet` |
| PNG screenshots | Add `--screenshot-format png` if later steps expect PNG |

Browse results with `gowitness report server`. `gowitness report migrate` upgrades a
database written by version 2.

### Two programs called httpx

Python's `httpx` HTTP client also installs a command called `httpx`. If `httpx -l hosts.txt`
prints a usage error about URLs, the Python one is first on your `PATH`. Check with
`command -v httpx` and put `~/go/bin` first. Kali packages ProjectDiscovery's tool as
`httpx-toolkit`.

## Retired Tools and Replacements

These tools no longer get updates. Old tutorials still recommend them.

| Tool | Last release | Use instead |
|---|---|---|
| Aquatone | 2019 | gowitness or EyeWitness |
| httprobe | 2019 | httpx |
| Sublist3r | 2020 | subfinder, Amass |
| Bucket Stream | No releases; last change 2020 | S3Scanner 3 or cloud_enum with generated names |
| kube-hunter | 0.6.8 (May 2022) | Kubescape or `trivy k8s` |
| DirBuster, dirb | Unmaintained | ffuf, feroxbuster or gobuster |
| S3Scanner 2.x (PyPI) | 2.0.2 (2021) | S3Scanner 3 (`go install -v github.com/sa7mon/s3scanner@latest`) |

ScoutSuite still works, but its last release was 5.14.0 in May 2024. Prowler is the
better-maintained choice for cloud configuration checks: version 5 covers AWS, Azure, Google
Cloud, Kubernetes, Microsoft 365, GitHub and more than a dozen other providers.

### Moving a script

| Old | Current |
|---|---|
| `cat hosts.txt \| httprobe` | `httpx -l hosts.txt -silent` |
| `cat hosts.txt \| aquatone` | `gowitness scan file -f hosts.txt --write-db` |
| `sublist3r -d example.com` | `subfinder -d example.com -all -silent` |
| `amass enum -passive -d example.com -o out.txt` | `amass enum -d example.com`, then `amass subs -names -d example.com -o out.txt` |
| `nuclei -l urls.txt -json -o out.json` | `nuclei -l urls.txt -jsonl -o out.jsonl` |
| `kube-hunter --remote 10.0.0.1` | `kubescape scan` or `trivy k8s --report summary`, using a kubeconfig you're authorised to use |
| `echo "::set-output name=count::5"` (GitHub Actions) | `echo "count=5" >> "$GITHUB_OUTPUT"` |

## Modern Workflow Integration

**Pin versions in automation.** `@latest` is fine on your workstation. In a scheduled
pipeline, a new release can change output formats overnight. Pin a version and update it on
purpose:

```bash
go install -v github.com/projectdiscovery/subfinder/v2/cmd/subfinder@v2.17.0
go install -v github.com/projectdiscovery/httpx/cmd/httpx@v1.13.1
go install -v github.com/projectdiscovery/nuclei/v3/cmd/nuclei@v3.11.1
```

**Record what ran.** Save each tool's version with its results (`subfinder -version`,
`nuclei -version`), so a change in results can be told apart from a change in tooling.

**Prefer published images to home-made ones.** ProjectDiscovery publishes images on Docker
Hub (`projectdiscovery/subfinder`, `projectdiscovery/httpx`, `projectdiscovery/nuclei`) and
SensePost publishes `ghcr.io/sensepost/gowitness`.
[Docker Quickstart](../quick-reference/docker-quickstart.md) wraps them in shell functions.

**Keep keys out of the pipeline definition.** Store API keys as CI secrets and write them
into each tool's config file at run time: `~/.config/subfinder/provider-config.yaml` for
subfinder and `~/.config/amass/datasources.yaml` for Amass.

**Report changes, not totals.** A daily run that lists 3,000 hosts gets ignored. Compare each
run with the last one and alert on what's new.
[Change Tracking](../examples/change_tracking.md) shows how.

Pipeline templates for GitHub Actions, GitLab CI and Jenkins are in
[automation/ci-cd-templates](../automation/ci-cd-templates/).

## Emerging Technologies

**Shorter certificate lifetimes.** CA/Browser Forum ballot SC-081 cuts the maximum lifetime
of public TLS certificates to 200 days from 15 March 2026, 100 days from 15 March 2027 and
47 days from 15 March 2029. Expect more certificate transparency entries per host and more
outages from failed renewals. Certificate expiry monitoring is now part of ASM, not an
afterthought.

```bash
# Hosts whose certificate has already expired
tlsx -l hosts.txt -expired -silent

# Expiry date for every HTTPS host
tlsx -l hosts.txt -json -silent | jq -r '[.host, .not_after] | @tsv'
```

**Certificate transparency logs are changing format.** Newer logs use the static CT API
(tiled logs such as Sunlight) rather than the original RFC 6962 API. Search services such
as crt.sh and Cert Spotter handle this for you; tools that read logs directly need to
support both.

**Exposed AI services.** Self-hosted model servers and agent tooling are now a common
finding: inference APIs, vector databases and Model Context Protocol (MCP) servers started
for testing and left open to the internet, often without authentication. Include them in
discovery for assets you're authorised to test:

```bash
# Ollama's API lists installed models, without authentication by default
naabu -list hosts.txt -p 11434 -silent | httpx -path /api/tags -mc 200 -silent
```

**AI in the workflow.** Language models are useful for summarising large result sets and
drafting reports. They are not reliable for scope decisions or for confirming a finding, so
check everything they produce. Get the client's agreement before sending their data to a
third-party model.

**Kubernetes and containers.** Use Kubescape or `trivy k8s` for cluster posture, run with
credentials you've been given. Most internet-facing Kubernetes exposure is still found the
ordinary way: an open API server (port 6443) or dashboard turns up in port scans and in
nuclei's `exposure` and `panel` templates.

**IPv6.** More services listen only on IPv6. Ask for AAAA records during resolution
(`dnsx -l subdomains.txt -aaaa -resp`), or IPv6-only hosts drop out of every later step.

## Best Practices for Modern ASM

1. **Choose maintained tools.** Look for a release in the last year, issues that get
   answers, and documented output formats. Check again every year: the retired tools
   above were standard choices a few years ago.
2. **Pin and record versions** in anything that runs on a schedule.
3. **Use structured output.** JSON Lines from each tool, joined with `jq`, survives
   format changes better than parsing human-readable text.
4. **Don't trust empty results.** Data sources fail quietly. subfinder reports "Found 0
   subdomains" when crt.sh returns an error; run with `-v` to see why.
5. **Stay inside scope and rate limits.** Keep a scope file, filter every target list
   against it, and use each tool's rate limit (`-rl` in subfinder, httpx and nuclei).
   See [Security Considerations](security_considerations.md).
6. **Keep secrets in config files** with `0600` permissions, never in scripts or on the
   command line, where they end up in shell history and CI logs.
