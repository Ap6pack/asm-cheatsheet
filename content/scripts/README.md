# Automation Scripts

Six scripts that turn the workflows on this site into repeatable jobs. Each one is a single readable file: a shell script, or one Python file. Download it, read it, then run it against a target you're authorized to assess.

| Script | Use it to | Scenario |
|---|---|---|
| [`basic_asm_scan.sh`](/scripts/basic_asm_scan.sh) | Map a domain: subdomains, live hosts, ports, screenshots | [Getting Started](../getting-started.md) |
| [`monitor_changes.py`](/scripts/monitor_changes.py) | Alert when a web page's content changes | [Change Tracking](../examples/change_tracking.md) |
| [`incident_response.sh`](/scripts/incident_response.sh) | Find a domain's exposed services fast during an incident | [Incident Response](/scenarios/incident-response) |
| [`ma_due_diligence.sh`](/scripts/ma_due_diligence.sh) | Assess an acquisition target's external footprint | [M&A Due Diligence](/scenarios/ma-due-diligence) |
| [`bug_bounty_recon.sh`](/scripts/bug_bounty_recon.sh) | Map a bug bounty program's targets, respecting scope | [Bug Bounty](/scenarios/bug-bounty) |
| [`compliance_audit.sh`](/scripts/compliance_audit.sh) | Collect external evidence for SOC 2, PCI DSS or HIPAA | [Compliance Audit](/scenarios/compliance-audit) |

## Before you run one

1. **Get permission.** Every script except `monitor_changes.py` scans the target, and `monitor_changes.py` fetches pages from it. Only point them at domains you own, or that you have written authorization to assess. `basic_asm_scan.sh` asks you to confirm this before it starts. See [Security Considerations](../resources/security_considerations.md).
2. **Read it.** These are short files. Know what a script will do before you run it, as you would with any script from the internet.
3. **Install what it needs.** Each section below lists its tools. Most need some of subfinder, httpx, nmap, gowitness, jq and curl. [Getting Started](../getting-started.md#2-install-the-tools-10-minutes) covers installing them.
4. **Make it executable:** `chmod +x script_name.sh`.

## basic_asm_scan.sh

Maps a domain in four steps, writing everything to a timestamped folder.

```bash
./basic_asm_scan.sh example.com
```

1. Finds subdomains passively with Amass.
2. Checks which serve the web with httpx, at 10 requests per second.
3. Scans the 1,000 most common ports on those hosts with nmap, at slow (`-T2`) timing.
4. Screenshots each web service with gowitness.

**Needs:** amass, httpx, nmap, gowitness. It skips any step whose tool is missing.

**Output:**

```text
asm_results_20261211_093000/
├── subdomains.txt        # every subdomain found
├── live_hosts.txt        # URLs that answered over HTTP(S)
├── hosts_for_nmap.txt    # those URLs reduced to hostnames
├── nmap_scan.nmap        # port scan (also .xml and .gnmap)
├── gowitness.sqlite3     # screenshot metadata
└── screenshots/          # one JPEG per web service
```

To read the results, see [Read the results](../getting-started.md#4-read-the-results) in Getting Started.

## monitor_changes.py

Fetches a list of URLs and tells you which pages changed since the last run. Use it to catch defacements, unexpected deployments, or a login page that suddenly appears.

```bash
pip3 install requests
printf 'https://example.com\nhttps://example.com/login\n' > urls.txt
python3 monitor_changes.py urls.txt
```

The first run records a SHA-256 hash and length for each page in `baseline.json`. Later runs compare against it, and print and save any differences to `changes.json`:

```json
{
  "url": "https://example.com/login",
  "change_detected": true,
  "old_hash": "9f2c…",
  "new_hash": "41ab…",
  "content_length_change": 150
}
```

To keep separate baselines for different lists, pass the file names: `python3 monitor_changes.py urls.txt my_baseline.json my_changes.json`.

**To run it every six hours**, add a cron entry (`crontab -e`):

```text
0 */6 * * * cd /path/to/monitor && python3 monitor_changes.py urls.txt
```

**Good to know:**

- It waits one second between requests.
- It doesn't verify TLS certificates, so it works on hosts with self-signed certificates. It won't alert you about certificate problems.
- Pages that embed timestamps or tokens change on every load. Monitor stable URLs, such as login pages and static content, to avoid constant alerts.

## incident_response.sh

During an incident, quickly lists what a domain exposes to the internet and flags the services most likely to matter.

```bash
./incident_response.sh example.com INC-2026-001
```

1. Finds subdomains with subfinder and crt.sh, plus Amass when it's installed.
2. Flags web services that look like admin panels, login pages or APIs.
3. Port scans for exposed databases and remote access, and lists the high-risk hosts.
4. Checks for readable `.git`, `.env`, AWS credential and SQL backup files.
5. Takes screenshots (when gowitness is installed) and writes an incident summary.

**Needs:** subfinder, httpx, dnsx, nmap, jq, curl. Optional: amass, gowitness.

## ma_due_diligence.sh

Assesses the external security of a company you're evaluating for acquisition, and writes a report for the deal team.

```bash
./ma_due_diligence.sh "Target Company" domains.txt
```

`domains.txt` lists the company's root domains, one per line.

1. Inventories subdomains across all of those domains from passive sources.
2. Profiles each web service's technology, and flags end-of-life versions.
3. Looks for S3 buckets and Azure storage named after the company.
4. Scores the findings and writes the report.

**Needs:** subfinder, httpx, jq, curl. Optional: amass, the GitHub CLI, a SecurityTrails API key, and dnsx for brute forcing.

## bug_bounty_recon.sh

Maps a bug bounty program's targets without straying out of scope, and writes a rate-limited test plan.

```bash
./bug_bounty_recon.sh acme scope.txt
```

In `scope.txt`, list in-scope domains one per line, and prefix out-of-scope ones with `!`:

```text
acme.com
*.acme.io
!legacy.acme.com
```

1. Finds subdomains of the in-scope entries, and drops anything out of scope.
2. Flags high-value hosts (APIs, admin, staging, authentication) and groups the live ones by technology.
3. Writes a test plan of nuclei commands, all rate limited.

**Needs:** subfinder, httpx, jq, curl. Optional: amass. To run the test plan: nuclei.

## compliance_audit.sh

Collects external evidence for an audit, with a SHA-256 manifest so the evidence can be shown to be untampered.

```bash
./compliance_audit.sh "Acme" domains.txt SOC2
```

The framework is `SOC2`, `PCI-DSS` or `HIPAA`.

1. Builds an inventory of web services from your root domains.
2. Scores the security headers on each one.
3. Records TLS protocol versions and certificate expiry dates. It uses testssl.sh when installed, and openssl otherwise.
4. Lists login pages, and whether each shows a sign of multi-factor authentication.
5. Writes an evidence summary and the manifest.

**Needs:** subfinder, httpx, jq, curl. Optional: testssl.sh.

## Troubleshooting

**`command not found`:** Install the missing tool. For the Go tools, make sure Go's bin directory is on your `PATH`: `export PATH="$PATH:$(go env GOPATH)/bin"`.

**`Permission denied`:** Make the script executable with `chmod +x`. You don't need `sudo`: without root, the scripts use nmap's TCP connect scan, and `incident_response.sh` switches to the faster SYN scan only when run as root.

**`ModuleNotFoundError: requests`:** Run `pip3 install requests`, inside a virtual environment if your system Python is managed.

**Empty results:** Check the domain's spelling. Small domains genuinely have few subdomains, and an empty `live_hosts.txt` can simply mean nothing answers over HTTP.

## Contributing a script

New scripts are welcome. A good one does one job, checks for authorization or scope, rate limits by default, and skips missing optional tools rather than failing. See the [contributing guide](../../CONTRIBUTING.md).
