# Advanced Techniques

Techniques for running ASM at scale: keeping scans reliable behind rate limits and WAFs,
finding origins exposed behind a CDN, tracking assets over time, building inventory from
cloud APIs, and ranking what you find. Use them only on assets you own or are authorised
to test.

---

## Working Within Rate Limits and WAFs

A scan that trips a WAF or rate limit doesn't just get blocked. It returns incomplete
results that look complete, and it can start an incident response at the target. Don't
try to evade the controls. Make your traffic easy to identify and slow enough to tolerate.

**Agree on source IPs.** Run scans from fixed IP addresses. On your own estate, ask the
team that runs the WAF to allowlist them, or to add an exception that applies only to those
addresses. In a client engagement, list them in the rules of engagement.

**Identify your traffic.** Send a User-Agent that names the scan and gives a contact, so a
defender who sees it knows who to call:

```bash
UA="ExampleCorp-ASM/1.0 (+mailto:security@example.com)"
httpx -l hosts.txt -H "User-Agent: $UA" -silent
nuclei -l urls.txt -H "User-Agent: $UA"
```

**Set rate limits in the tool, not with sleep.** Each tool has its own controls:

```bash
# httpx: requests per second and concurrent threads
httpx -l hosts.txt -rl 20 -t 10

# nuclei: requests per second, templates run in parallel, hosts per template,
# and give up on a host after 10 errors
nuclei -l urls.txt -rl 20 -c 10 -bs 10 -mhe 10

# subfinder: requests per second to each data source
subfinder -d example.com -rl 10
```

**Back off when asked.** HTTP 429 and 503 often come with a `Retry-After` header. Honour it
in your own scripts:

```bash
# fetch URL, waiting as long as the server asks when it rate-limits us
polite_fetch() {
    local url="$1" attempt wait headers status
    headers=$(mktemp)
    for attempt in 1 2 3 4; do
        status=$(curl -s -o /dev/null -D "$headers" -w '%{http_code}' --max-time 15 "$url")
        if [ "$status" != 429 ] && [ "$status" != 503 ]; then
            echo "$status $url"
            rm -f "$headers"
            return 0
        fi
        # Retry-After in seconds; back off exponentially if it's missing or a date
        wait=$(awk 'tolower($1) == "retry-after:" {print $2+0}' "$headers")
        [ "${wait:-0}" -gt 0 ] || wait=$((2 ** attempt))
        sleep "$wait"
    done
    echo "gave up after $attempt attempts: $url" >&2
    rm -f "$headers"
    return 1
}
```

If you're still blocked after slowing down, stop and talk to the owner. A block is the
owner's answer about acceptable traffic, not a puzzle to solve.

---

## Finding Origins Exposed Behind a CDN

A CDN or cloud WAF only protects an origin server that refuses traffic from everywhere else.
If the origin answers requests sent straight to its IP address, an attacker who finds that
address skips the WAF entirely. Check this for your own services.

**1. Find which hosts sit behind a CDN or WAF.**

```bash
httpx -l hosts.txt -cdn -ip -json -silent \
  | jq -r 'select(.cdn == true) | [.input, .cdn_name] | @tsv' > behind_cdn.tsv
```

**2. Collect candidate origin addresses.** The reliable source is your own cloud inventory
(see [Inventory From Cloud APIs](#inventory-from-cloud-apis)). Historical DNS records from
before the CDN was added, and sibling hostnames that aren't behind the CDN
(`origin.`, `direct.`, `staging.`), are common leaks.

**3. Request the site from each candidate directly.** `--resolve` sends the real hostname
in both the TLS handshake and the Host header, so the origin serves the site if it will:

```bash
host=www.example.com
for ip in $(cat candidate_origins.txt); do
    code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 \
        --resolve "$host:443:$ip" "https://$host/")
    echo "$ip $code"
done
```

A `200` with the same content as the public site means the origin is exposed. Fix it by
accepting connections only from the CDN's published IP ranges, or by using the CDN's
authenticated origin feature (for example, Cloudflare Authenticated Origin Pulls or
CloudFront origin access control for S3).

---

## Tracking Asset History

The most useful output of a recurring scan is what changed. A single SQLite table records
when each name was first and last seen, and two queries report what's new and what's gone:

```bash
#!/bin/bash
# asset_history.sh: record today's resolving names and report what changed.
# Usage: ./asset_history.sh resolved.txt
set -euo pipefail

DB="${ASM_DB:-asm_history.db}"
TODAY="${1:?usage: $0 resolved.txt}"

sqlite3 "$DB" <<SQL
CREATE TABLE IF NOT EXISTS assets (
    name       TEXT PRIMARY KEY,
    first_seen TEXT NOT NULL,
    last_seen  TEXT NOT NULL
);
CREATE TEMP TABLE today (name TEXT PRIMARY KEY);
.import '$TODAY' today

-- Never seen before
SELECT 'new  ' || name FROM today
 WHERE name NOT IN (SELECT name FROM assets);

-- Present in the previous run, missing from this one
SELECT 'gone ' || name FROM assets
 WHERE last_seen = (SELECT MAX(last_seen) FROM assets)
   AND name NOT IN (SELECT name FROM today);

INSERT INTO assets (name, first_seen, last_seen)
    SELECT name, datetime('now'), datetime('now') FROM today WHERE true
    ON CONFLICT (name) DO UPDATE SET last_seen = excluded.last_seen;
SQL
```

```bash
subfinder -d example.com -silent | dnsx -silent | sort -u > resolved.txt
./asset_history.sh resolved.txt
```

The same pattern extends to ports, certificates or technologies: one table per kind of
observation, keyed on what identifies it (`host:port`, certificate fingerprint). A
"gone" entry deserves as much attention as a new one: a removed host whose DNS record
remains is a subdomain takeover candidate.

---

## Inventory From Cloud APIs

Discovery from the outside finds what an attacker can find. For accounts you control, the
cloud provider's API is the authoritative list. Use both, and investigate the differences.

**ProjectDiscovery cloudlist** reads many providers from one config file
(`~/.config/cloudlist/provider-config.yaml`):

```bash
go install -v github.com/projectdiscovery/cloudlist/cmd/cloudlist@latest

# Every public IP and hostname across the configured accounts
cloudlist -ep -silent -o cloud_assets.txt

# Or use credentials already in the environment (AWS, Google Cloud, Azure, ...)
cloudlist -ad -ep -silent -o cloud_assets.txt
```

**AWS CLI**, across every enabled region, with read-only credentials:

```bash
for region in $(aws ec2 describe-regions --query 'Regions[].RegionName' --output text); do
    # Public IPs of running instances
    aws ec2 describe-instances --region "$region" \
        --filters Name=instance-state-name,Values=running \
        --query 'Reservations[].Instances[].PublicIpAddress' --output text
    # Elastic IPs, attached or not
    aws ec2 describe-addresses --region "$region" --query 'Addresses[].PublicIp' --output text
    # Internet-facing load balancers
    aws elbv2 describe-load-balancers --region "$region" \
        --query 'LoadBalancers[?Scheme==`internet-facing`].DNSName' --output text
done | tr '\t' '\n' | grep -v '^None$' | sort -u > aws_public.txt
```

**Azure and Google Cloud:**

```bash
az network public-ip list --query '[].ipAddress' -o tsv
gcloud compute addresses list --filter='addressType=EXTERNAL' --format='value(address)'
```

**Kubernetes:** pass `--context` rather than switching contexts, so the script doesn't
change which cluster your other terminals talk to:

```bash
for ctx in $(kubectl config get-contexts -o name); do
    kubectl --context "$ctx" get services --all-namespaces -o json \
      | jq -r --arg ctx "$ctx" '.items[]
          | select(.spec.type == "LoadBalancer")
          | [$ctx, .metadata.namespace, .metadata.name,
             (.status.loadBalancer.ingress[]? | .ip // .hostname)] | @tsv'
done
```

**Compare the two views.** Resolve what you discovered from outside and compare it with
the cloud inventory:

```bash
dnsx -l resolved.txt -a -resp-only -silent | sort -u > dns_ips.txt
grep -E '^[0-9.]+$' cloud_assets.txt | sort -u > cloud_ips.txt

# Public DNS points here, but no account you know of owns it:
# someone else's infrastructure, an unknown account, or a dangling record
comm -23 dns_ips.txt cloud_ips.txt

# You own it and it's public, but no DNS name points at it: check whether it should exist
comm -13 dns_ips.txt cloud_ips.txt
```

---

## Prioritising Findings

Rules you can explain beat a model nobody can audit. Score each asset from facts you
already collect, and record the reasons with the score so the ranking can be argued with:

| Signal | Why it matters | Points |
|---|---|---|
| nuclei finding on CISA's Known Exploited Vulnerabilities list | Being exploited now | 50 |
| Database, remote access or admin port open to the internet | Direct path to data or control | 30 |
| Login page or admin panel | Target for credential attacks | 20 |
| New since the last run | Nobody has reviewed it | 15 |
| Expired or self-signed certificate | Sign of an unmaintained service | 10 |
| Name contains `dev`, `test`, `staging`, `old` | Often less hardened | 5 |

CISA publishes the KEV list as JSON, so nuclei findings can be checked against it:

```bash
curl -s https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json \
  | jq -r '.vulnerabilities[].cveID' | sort -u > kev.txt

# nuclei findings whose CVE is on the KEV list
jq -r 'select(.info.classification."cve-id" != null)
       | .info.classification."cve-id"[] as $cve | [$cve, ."matched-at"] | @tsv' findings.jsonl \
  | awk -F'\t' 'NR == FNR { kev[toupper($1)] = 1; next } toupper($1) in kev' kev.txt -
```

For CVEs that aren't on the list yet, FIRST's [EPSS](https://www.first.org/epss/) gives the
probability of exploitation in the next 30 days, and is a better tiebreaker than CVSS alone.
