# Getting Started

In about 30 minutes you'll map the external attack surface of a domain. You'll find its subdomains, see which of them run web services, check the common ports, and screenshot what's there. Then you'll learn to read the results, which is where the real skill lies.

You need a terminal (macOS, Linux, or WSL on Windows) and a domain you're allowed to scan.

## 1. Pick a target you're allowed to scan

Some steps only read public data. Others send traffic to the target, and those need permission.

| Step | Touches the target? | Needs permission? |
|---|---|---|
| Find subdomains (subfinder) | No: queries public sources such as certificate logs | Usually not, since it only reads public data, but stick to domains you have a reason to assess |
| Check live hosts (httpx) | Yes: one HTTP request per host | Yes |
| Port scan (nmap) | Yes | Yes |
| Screenshots (gowitness) | Yes: loads each page | Yes |

Good choices:

- **A domain you own**, or one your employer has authorized you, in writing, to assess.
- **A bug bounty program's in-scope domains**, following that program's rules.
- **`scanme.nmap.org`**, for the port scan step only. The Nmap project permits Nmap scans of it, at most about a dozen a day. It has no subdomains to discover.

If you have none of these, you can still learn the most important part. The [Read Your First Scan](/labs/triage-first-scan) lab gives you real-looking output from this exact workflow to practise on.

Read [Security Considerations](resources/security_considerations.md) before scanning anything you don't own outright.

## 2. Install the tools (10 minutes)

Three of the four tools are written in Go. Install Go from [go.dev/dl](https://go.dev/dl/), or with `brew install go` on macOS, then:

```bash
go install -v github.com/projectdiscovery/subfinder/v2/cmd/subfinder@latest
go install -v github.com/projectdiscovery/httpx/cmd/httpx@latest
go install -v github.com/sensepost/gowitness@latest
```

Install nmap from your package manager:

```bash
sudo apt install nmap   # Debian / Ubuntu
brew install nmap       # macOS
```

Check that everything is on your `PATH`:

```bash
subfinder -version && httpx -version && gowitness version && nmap --version
```

If you get `command not found` for the Go tools, add Go's bin directory to your `PATH` (and to your shell profile, so it sticks):

```bash
export PATH="$PATH:$(go env GOPATH)/bin"
```

**Note:** Some Linux distributions ship an unrelated program called `httpx` (a Python HTTP client). If `httpx -version` doesn't mention ProjectDiscovery, run `$(go env GOPATH)/bin/httpx` instead.

## 3. Run the scan (10 minutes)

Make a folder for the results, and set your target once:

```bash
mkdir asm-first-scan && cd asm-first-scan
TARGET=example.com   # replace with your authorized domain
```

### Find subdomains

```bash
subfinder -d "$TARGET" -silent -o subdomains.txt
wc -l subdomains.txt
```

subfinder asks public sources what subdomains exist: certificate transparency logs, passive DNS and search engines. Nothing is sent to the target. With no API keys configured, it uses only the free sources. That's fine for a first scan.

### Check which ones serve the web

```bash
httpx -l subdomains.txt -silent -status-code -title -tech-detect -rate-limit 10 -o live.txt
cat live.txt
```

Each line shows a URL, its HTTP status code, the page title and the detected technology, for example:

```text
https://staging.example.com [200] [Staging - Admin Login] [nginx,PHP]
```

`-rate-limit 10` keeps httpx to ten requests a second, which is polite and unlikely to trip defences.

### Scan the common ports

nmap needs hostnames, not URLs, so strip the scheme, port and path first:

```bash
cut -d' ' -f1 live.txt | sed -E 's#^[a-z]+://##; s#[:/].*$##' | sort -u > hosts.txt
nmap -iL hosts.txt --top-ports 100 -T2 -oN ports.txt
```

`--top-ports 100` checks the 100 most common ports, and `-T2` scans slowly to stay gentle. Expect a few minutes per host.

### Screenshot every web service

```bash
cut -d' ' -f1 live.txt > urls.txt
gowitness scan file -f urls.txt
ls screenshots/
```

gowitness opens each URL in a headless browser and saves a JPEG to `screenshots/`. Flicking through the screenshots is the fastest way to spot what doesn't belong.

**Prefer one command?** [`basic_asm_scan.sh`](/scripts/basic_asm_scan.sh) runs the same four steps, using Amass for subdomain discovery. See [Automation Scripts](scripts/README.md).

## 4. Read the results

Running the tools is the easy part. The skill is deciding what matters. Work through your output with these questions:

**In `subdomains.txt` and `live.txt`:**

- **Names that suggest work in progress:** `dev`, `staging`, `test`, `uat`, `old`, `beta`. These are often less hardened than production, and sometimes forgotten entirely.
- **Admin and login pages:** titles containing `Login`, `Admin`, `Dashboard`, `Jenkins` or `Grafana`. Should these be on the public internet at all?
- **Status codes:** `401` and `403` mean something is there and it's protected, which is worth knowing. A `200` on an admin path is worse.
- **Technology:** an old CMS or framework version is a lead to check against known vulnerabilities.

**In `ports.txt`:**

- **Remote access:** `22` (SSH), `3389` (RDP) and `23` (Telnet, which is unencrypted) should rarely face the internet.
- **Databases:** `3306` (MySQL), `5432` (PostgreSQL), `1433` (SQL Server), `27017` (MongoDB) and `6379` (Redis) should almost never be reachable from outside.

**In `screenshots/`:**

- Default install pages, directory listings, error pages that reveal software versions, and anything you didn't expect to find.

If this is your own domain, each finding is a question for its owner: is this meant to be exposed? If you've found a problem on someone else's system, stop there and report it through their disclosure process. Don't probe further.

**Practise this step:** [Read Your First Scan](/labs/triage-first-scan) (15 minutes) and [Forty Findings, One Afternoon](/labs/triage-prioritize-findings) (20 minutes) give you realistic output and check your judgement.

## 5. Where to go next

- **[Learning Path](resources/learning_guide.md):** 12 modules from fundamentals to running an ASM program, each with a quiz.
- **[Labs](/labs):** replay real breaches such as Capital One (2019), and choose the controls that would have stopped them.
- **[Workflows](examples/practical_workflows.md):** step-by-step procedures, such as a subdomain takeover sweep.
- **[Automation Scripts](scripts/README.md):** turn this scan into a repeatable job.

## Troubleshooting

**`command not found` after `go install`:** Go's bin directory isn't on your `PATH`. Run `export PATH="$PATH:$(go env GOPATH)/bin"`.

**subfinder finds nothing:** Check the spelling, and try a larger domain you're allowed to assess. Small domains genuinely have few subdomains. Adding free API keys for subfinder's sources (see the [subfinder README](https://github.com/projectdiscovery/subfinder)) finds more.

**httpx finds no live hosts:** The subdomains may be internal-only, or no longer in use. That's a finding in itself: stale DNS records can lead to subdomain takeover.

**nmap reports `Failed to resolve`:** A URL got into `hosts.txt`. Rerun the `cut | sed` line above, which strips `https://` and ports.

**gowitness fails to start a browser:** It needs Chrome or Chromium installed. Install one, or point gowitness at an existing browser with `--chrome-path`.

Found a mistake in this guide? [Open an issue](https://github.com/Ap6pack/asm-cheatsheet/issues).
