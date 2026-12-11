# ASM Scenario-Based Command Cards

**Professional-grade reference for real-world situations**

---

## SCENARIO 1: Incident Response - Rapid Asset Discovery
**Time Critical: Complete assessment in under 30 minutes**

### Phase 1: Immediate Discovery (5 minutes)

The three phases below are one script, run top to bottom: find the domain's subdomains, check which expose risky services, then collect evidence and write a summary for the incident record.

**You need:** [subfinder](/tools/subfinder), [httpx](/tools/httpx), [dnsx](/tools/dnsx), `nmap`, `jq` and `curl`. [Amass](/tools/amass) adds more subdomains and [GoWitness](/reference/screenshot-tools) adds screenshots; the script skips either one if it is not installed.

**How to use it:**

1. [Download incident_response.sh](/scripts/incident_response.sh) (or copy the code from all three phases, in order), then make it executable: `chmod +x incident_response.sh`
2. Run it with the domain and, optionally, your incident ID. For example: `./incident_response.sh example.com INC-2024-001`
3. Open `INCIDENT_SUMMARY.md` in the `incident_<id>` folder. `HIGH_RISK.txt` lists hosts with database or remote-access ports open, and `exposed_files.txt` lists files such as `.git/HEAD` or `.env` that were readable.

Run it as root for a faster SYN port scan; otherwise nmap uses a full TCP connect scan.

```bash
#!/bin/bash
# INCIDENT RESPONSE RAPID DISCOVERY
# Only scan domains you own or are authorized to assess
DOMAIN="$1"
INCIDENT_ID="${2:-INC-$(date +%Y%m%d-%H%M%S)}"
OUTPUT_DIR="incident_${INCIDENT_ID}"

if [ -z "$DOMAIN" ]; then
    echo "Usage: $0 <domain> [incident-id]" >&2
    exit 1
fi

# Stop now rather than halfway through if a required tool is missing
for tool in subfinder httpx dnsx nmap jq curl; do
    command -v "$tool" &>/dev/null || { echo "Error: Missing required tool: $tool" >&2; exit 1; }
done

# Create incident workspace
mkdir -p "${OUTPUT_DIR}" || { echo "Error: Failed to create directory" >&2; exit 1; }
cd "${OUTPUT_DIR}" || exit 1

# Log incident details
cat > incident.log << EOF
Incident ID: ${INCIDENT_ID}
Domain: ${DOMAIN}
Started: $(date)
Analyst: $(whoami)
EOF

log() { echo "[$(date +%T)] $*" | tee -a incident.log; }

# Parallel subdomain discovery, two minutes per source
log "Starting rapid discovery..."
DOMAIN_RE="${DOMAIN//./\\.}"
{
    timeout 120 subfinder -d "${DOMAIN}" -all -silent < /dev/null &
    if command -v amass &>/dev/null; then
        { timeout 120 amass enum -d "${DOMAIN}" -timeout 2 < /dev/null > /dev/null
          amass subs -names -nocolor -d "${DOMAIN}"; } &
    fi
    # crt.sh is often slow or down; a failed lookup must not stop the others
    timeout 120 curl -s "https://crt.sh/?q=%25.${DOMAIN}&output=json" | \
        jq -r '.[].name_value' 2>/dev/null &
    wait
} | tr 'A-Z' 'a-z' | tr -s ' \t' '\n' | sed 's/^\*\.//' | \
    grep -E "^([a-z0-9_-]+\.)*${DOMAIN_RE}$" | sort -u > subdomains.txt
# Every source's output is split into words and only names under ${DOMAIN}
# are kept, which also copes with Amass printing graph lines, not plain names

log "Found $(wc -l < subdomains.txt) subdomains"
```

### Phase 2: Critical Service Identification (10 minutes)
```bash
# Identify live critical services: pages that look like admin panels, logins or APIs
log "Identifying critical services..."
httpx -l subdomains.txt -silent -no-color -threads 50 -timeout 5 \
    -status-code -title -tech-detect \
    -match-regex '(?i)(admin|login|dashboard|api|graphql|phpmyadmin|jenkins|gitlab)' \
    -o critical_services.txt < /dev/null > /dev/null

# Quick port scan for database and remote access services
CRITICAL_PORTS="22,23,445,1433,3306,3389,5432,5900,6379,9200,27017"
dnsx -l subdomains.txt -silent -a -resp-only < /dev/null | sort -u > ips.txt

# A SYN scan (-sS) needs root; without it, use a full connect scan
SCAN_TYPE="-sT"
[ "$(id -u)" -eq 0 ] && SCAN_TYPE="-sS"

: > critical_ports.txt
if [ -s ips.txt ]; then
    nmap -iL ips.txt -p "${CRITICAL_PORTS}" ${SCAN_TYPE} -Pn -T4 --open \
        --max-retries 1 --host-timeout 30s -oG - | \
        grep -E "Host:.*Ports:" > critical_ports.txt
fi

# High risk: telnet, SMB, databases, RDP, VNC, Redis, Elasticsearch and MongoDB.
# Matched by port number: nmap's names for these vary (MongoDB is "mongod",
# RDP "ms-wbt-server", Elasticsearch "wap-wsp")
grep -E "[ ,](23|445|1433|3306|3389|5432|5900|6379|9200|27017)/open" \
    critical_ports.txt > HIGH_RISK.txt

if [ -s HIGH_RISK.txt ]; then
    echo "Warning: HIGH RISK SERVICES EXPOSED:" | tee -a incident.log
    tee -a incident.log < HIGH_RISK.txt
fi
```

### Phase 3: Evidence Collection (10 minutes)
```bash
# Collect evidence for incident report
log "Collecting evidence..."
cut -d' ' -f1 critical_services.txt > critical_urls.txt

# Take screenshots of critical services (GoWitness 3)
if command -v gowitness &>/dev/null && [ -s critical_urls.txt ]; then
    gowitness scan file -f critical_urls.txt -s screenshots \
        --timeout 10 --delay 1 --write-db --quiet
fi

# Check for exposed sensitive files. A file counts only if it returns 200 and
# its content looks like the real thing: many sites answer 200 to every path.
: > exposed_files.txt
while read -r url; do
    while read -r path signature; do
        body=$(curl -s --max-time 5 -w '\n%{http_code}' "${url}/${path}")
        code="${body##*$'\n'}"
        if [ "$code" = "200" ] && grep -qE "$signature" <<< "${body%$'\n'*}"; then
            echo "[EXPOSED] ${url}/${path}" >> exposed_files.txt
        fi
    done << 'EOF'
.git/HEAD ^ref: refs/
.env ^[A-Z_]+=
.aws/credentials aws_access_key_id
backup.sql (CREATE TABLE|INSERT INTO)
EOF
done < critical_urls.txt

# Generate incident summary
cat > INCIDENT_SUMMARY.md << EOF
# Incident Response Summary
**ID:** ${INCIDENT_ID}
**Domain:** ${DOMAIN}
**Time:** $(date)

## Statistics
- Total Subdomains: $(wc -l < subdomains.txt)
- Critical Services: $(wc -l < critical_services.txt)
- Hosts With High Risk Ports: $(wc -l < HIGH_RISK.txt)
- Exposed Files: $(wc -l < exposed_files.txt)

## Critical Findings
$(cat HIGH_RISK.txt exposed_files.txt | grep . || echo "None detected")

## Immediate Actions Required
1. Isolate exposed database services
2. Review authentication on admin panels
3. Audit exposed configuration files
4. Enable network segmentation
EOF

log "Assessment complete. See ${OUTPUT_DIR}/INCIDENT_SUMMARY.md"
```

---

## SCENARIO 2: M&A Due Diligence - Comprehensive Assessment
**Thorough analysis for acquisition targets**

### Phase 1: Asset Inventory (2 hours)

The three phases below are one script, run top to bottom: inventory every domain the target owns, profile what runs on it, then score the findings in a report for the deal team.

**You need:** [subfinder](/tools/subfinder), [httpx](/tools/httpx), `jq` and `curl`. Optional sources are used when available and skipped otherwise: [Amass](/tools/amass), a SecurityTrails API key in `SECURITYTRAILS_API`, the GitHub CLI (`gh`, signed in), and, for DNS brute forcing, [dnsx](/tools/dnsx) with `ACTIVE_SCAN=true` and a wordlist in `WORDLIST`.

**How to use it:**

1. [Download ma_due_diligence.sh](/scripts/ma_due_diligence.sh) (or copy the code from all three phases, in order), then make it executable: `chmod +x ma_due_diligence.sh`
2. List the target's root domains in a text file, one per line. Only include domains the acquisition gives you written authorization to assess.
3. Run it with the company name and the domains file. For example: `./ma_due_diligence.sh "Target Corp" domains.txt`
4. Open `reports/security_findings.md` in the `MA_<company>_<timestamp>` folder. The evidence behind it is in `analysis/` (`technology_profile.json`, `risks.txt`, `cloud_exposure.txt`) and `discovery/`.

Version-based findings only appear where a server discloses its version, and storage buckets are matched by name, so confirm with the target that a bucket is really theirs before reporting it.

```bash
#!/bin/bash
# M&A COMPREHENSIVE ASSET DISCOVERY
# Only assess a target you have written authorization for
TARGET_COMPANY="$1"
DOMAINS_FILE="$2"  # File containing all known domains, one per line

if [ -z "$TARGET_COMPANY" ] || [ ! -s "$DOMAINS_FILE" ]; then
    echo "Usage: $0 <company> <domains-file>" >&2
    exit 1
fi
for tool in subfinder httpx jq curl; do
    command -v "$tool" &>/dev/null || { echo "Error: Missing required tool: $tool" >&2; exit 1; }
done

# Assessment workspace and record
MA_DIR="MA_${TARGET_COMPANY// /_}_$(date +%Y%m%d_%H%M%S)"
mkdir -p "${MA_DIR}"/{discovery,analysis,evidence,reports}
mapfile -t DOMAINS < <(grep -v '^[[:space:]]*$' "$DOMAINS_FILE")
jq -n --arg company "$TARGET_COMPANY" --arg start "$(date -Iseconds)" \
    '{company: $company, start_time: $start, domains: $ARGS.positional}' \
    --args "${DOMAINS[@]}" > "${MA_DIR}/assessment.json"

# Comprehensive subdomain enumeration
deep_subdomain_discovery() {
    local domain="$1"
    local output_dir="${MA_DIR}/discovery/${domain}"
    local domain_re="${domain//./\\.}"
    mkdir -p "${output_dir}"
    
    echo "[+] Deep discovery for ${domain}"
    
    # Multiple enumeration sources with progress tracking
    {
        # Passive sources
        echo "[1/8] Subfinder..." >&2
        timeout 300 subfinder -d "${domain}" -all -silent -o "${output_dir}/subfinder.txt" < /dev/null > /dev/null
        
        echo "[2/8] Amass passive..." >&2
        if command -v amass &>/dev/null; then
            timeout 600 amass enum -d "${domain}" < /dev/null > /dev/null
            amass subs -names -d "${domain}" -o "${output_dir}/amass_passive.txt"
        fi
        
        echo "[3/8] Certificate Transparency..." >&2
        # crt.sh is often slow or down; a failed lookup leaves an empty file
        curl -s --max-time 120 "https://crt.sh/?q=%25.${domain}&output=json" | \
            jq -r '.[].name_value' 2>/dev/null > "${output_dir}/crt.txt"
        
        echo "[4/8] SecurityTrails..." >&2
        [ -n "${SECURITYTRAILS_API:-}" ] && \
            curl -s "https://api.securitytrails.com/v1/domain/${domain}/subdomains" \
                -H "apikey: ${SECURITYTRAILS_API}" | \
                jq -r '.subdomains[]?' 2>/dev/null | sed "s/$/.${domain}/" > "${output_dir}/securitytrails.txt"
        
        echo "[5/8] Wayback Machine..." >&2
        curl -s --max-time 120 "https://web.archive.org/cdx/search/cdx?url=*.${domain}/*&output=text&fl=original&collapse=urlkey" | \
            sed -e 's_^https*://__' -e 's_[/:?].*__' | sort -u > "${output_dir}/wayback.txt"
        
        echo "[6/8] GitHub code search..." >&2
        # Hostnames mentioned in public code, from the matching snippets
        command -v gh &>/dev/null && gh auth status &>/dev/null && \
            gh api -X GET search/code -f q="\"${domain}\"" -f per_page=100 \
                -H "Accept: application/vnd.github.text-match+json" \
                --jq '.items[].text_matches[]?.fragment' 2>/dev/null > "${output_dir}/github.txt"
        
        echo "[7/8] DNS brute force..." >&2
        # Only if explicitly authorized: this sends traffic to the target's DNS
        [ "${ACTIVE_SCAN:-false}" == "true" ] && [ -s "${WORDLIST:-}" ] && \
            dnsx -silent -d "${domain}" -w "${WORDLIST}" -o "${output_dir}/bruteforce.txt" < /dev/null > /dev/null
        
        echo "[8/8] Consolidating results..." >&2
        # Split every source into words and keep only names under the domain
        echo "${domain}" | cat - "${output_dir}"/{subfinder,amass_passive,crt,securitytrails,wayback,github,bruteforce}.txt 2>/dev/null | \
            tr 'A-Z' 'a-z' | tr -s ' \t"'"'"'<>()[]{},;=/:@' '\n' | sed 's/^\*\.//' | \
            grep -E "^([a-z0-9_-]+\.)*${domain_re}$" | sort -u > "${output_dir}/all_subdomains.txt"
        
    } 2>&1 | tee "${output_dir}/discovery.log"
    
    echo "[+] Found $(wc -l < "${output_dir}/all_subdomains.txt") unique subdomains for ${domain}"
}

# Parallel processing for multiple domains
while IFS= read -r domain; do
    [ -z "$domain" ] && continue
    deep_subdomain_discovery "${domain}" &
    # Limit parallel jobs to prevent resource exhaustion
    [ "$(jobs -r | wc -l)" -ge 5 ] && wait -n
done < "${DOMAINS_FILE}"
wait
```

### Phase 2: Technology & Risk Analysis
```bash
# Technology stack profiling with vulnerability correlation
technology_risk_assessment() {
    local all_hosts="${MA_DIR}/discovery/all_hosts.txt"
    local profile="${MA_DIR}/analysis/technology_profile.json"
    local risks="${MA_DIR}/analysis/risks.txt"
    
    # Aggregate all discovered hosts
    cat "${MA_DIR}"/discovery/*/all_subdomains.txt | sort -u > "${all_hosts}"
    
    echo "[+] Analyzing technology stack and vulnerabilities..."
    httpx -l "${all_hosts}" -silent \
        -status-code -title -tech-detect -server -content-type \
        -response-time -content-length -cdn -tls-grab \
        -threads 50 -timeout 10 -json -o "${MA_DIR}/discovery/httpx.json" < /dev/null > /dev/null
    
    jq -c 'select(.status_code != null) | {
            url, status: .status_code, title, tech, server: .webserver,
            tls: (.tls // {} | {version: .tls_version, expires: .not_after, issuer: .issuer_cn}),
            cdn: .cdn_name, response_time: .time
        }' "${MA_DIR}/discovery/httpx.json" > "${profile}"
    
    # Technology summary
    jq -r '.tech[]?' "${profile}" | sort | uniq -c | sort -rn > "${MA_DIR}/analysis/tech_summary.txt"
    
    # Flag outdated versions. httpx reports technologies as "Name:version"
    # (for example "PHP:7.2.0"), and only when the server discloses the version.
    : > "${risks}"
    jq -r '.url as $url | .tech[]? | "\($url)\t\(.)"' "${profile}" | \
    while IFS=$'\t' read -r url tech; do
        case "$tech" in
            WordPress*)
                echo "INFO: ${url} runs WordPress - check for outdated plugins" ;;
            "PHP:5."*|"PHP:7."*)
                echo "CRITICAL: ${url} runs end-of-life PHP ${tech#*:}" ;;
            "PHP:8.0."*|"PHP:8.1."*)
                echo "HIGH: ${url} runs end-of-life PHP ${tech#*:}" ;;
            "Apache HTTP Server:2.0."*|"Apache HTTP Server:2.2."*)
                echo "HIGH: ${url} runs end-of-life Apache ${tech#*:}" ;;
            "OpenSSL:0."*|"OpenSSL:1.0."*)
                echo "HIGH: ${url} runs end-of-life OpenSSL ${tech#*:}" ;;
            "IIS:5"*|"IIS:6"*|"IIS:7"*)
                echo "CRITICAL: ${url} runs end-of-life IIS ${tech#*:}" ;;
        esac
    done >> "${risks}"
}

# Cloud storage named after the company. A name match is not proof of
# ownership: confirm a bucket belongs to the target before reporting it.
cloud_infrastructure_discovery() {
    echo "[+] Discovering cloud infrastructure..."
    local exposure="${MA_DIR}/analysis/cloud_exposure.txt"
    local listing="${MA_DIR}/evidence/listing.xml"
    : > "${exposure}"
    
    for domain in $(cat "${DOMAINS_FILE}"); do
        local company_name
        company_name=$(echo "$domain" | cut -d'.' -f1 | tr 'A-Z' 'a-z')
        
        # AWS S3: 404 = no bucket, 403 = exists but private, 200 = anyone can list it
        for pattern in "" "-backup" "-dev" "-prod" "-staging" "-uploads" "-public" "-private" "-logs" "-data"; do
            local bucket="${company_name}${pattern}"
            case $(curl -s -o "${listing}" -w '%{http_code}' --max-time 10 "https://${bucket}.s3.amazonaws.com/") in
                200)
                    echo "EXPOSED: S3 bucket ${bucket} can be listed by anyone" >> "${exposure}"
                    grep -o '<Key>[^<]*' "${listing}" | sed 's/<Key>//' | head -20 | \
                        sed "s|^|${bucket}/|" >> "${MA_DIR}/evidence/s3_contents.txt" ;;
                403)
                    echo "INFO: S3 bucket ${bucket} exists (private)" >> "${exposure}" ;;
            esac
        done
        
        # Azure Blob Storage: account names are lowercase letters and digits only.
        # An account that exists has a DNS record; a container anyone can list
        # answers 200 to a list request.
        for pattern in "" "backup" "dev" "prod" "staging"; do
            local account
            account=$(echo "${company_name}${pattern}" | tr -cd 'a-z0-9' | cut -c1-24)
            getent hosts "${account}.blob.core.windows.net" > /dev/null || continue
            echo "INFO: Azure storage account ${account} exists" >> "${exposure}"
            for container in public files uploads backup images data; do
                if [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 \
                    "https://${account}.blob.core.windows.net/${container}?restype=container&comp=list")" = "200" ]; then
                    echo "EXPOSED: Azure container ${account}/${container} can be listed by anyone" >> "${exposure}"
                fi
            done
        done
    done
    rm -f "${listing}"
}

technology_risk_assessment
cloud_infrastructure_discovery
```

### Phase 3: Comprehensive Security Assessment
```bash
# Full security evaluation with scoring
security_scoring() {
    local score=100
    local findings="${MA_DIR}/reports/security_findings.md"
    local risks="${MA_DIR}/analysis/risks.txt"
    local exposure="${MA_DIR}/analysis/cloud_exposure.txt"
    
    # Count findings (grep -c prints 0 for none; the :-0 covers a missing file)
    local critical_count high_count exposed_count
    critical_count=$(grep -c "^CRITICAL:" "${risks}" 2>/dev/null); critical_count=${critical_count:-0}
    high_count=$(grep -c "^HIGH:" "${risks}" 2>/dev/null); high_count=${high_count:-0}
    exposed_count=$(grep -c "^EXPOSED:" "${exposure}" 2>/dev/null); exposed_count=${exposed_count:-0}
    
    # Critical -20, high -10, exposed storage -5 each, never below 0
    score=$((score - critical_count * 20 - high_count * 10 - exposed_count * 5))
    [ $score -lt 0 ] && score=0
    
    cat > "${findings}" << EOF
# Security Assessment Report
**Company:** ${TARGET_COMPANY}
**Date:** $(date)
**Assessor:** $(whoami)

## Executive Summary

**Security Score: ${score}/100**

- Domains assessed: $(grep -cv '^\s*$' "${DOMAINS_FILE}")
- Hosts discovered: $(wc -l < "${MA_DIR}/discovery/all_hosts.txt")
- Web services profiled: $(wc -l < "${MA_DIR}/analysis/technology_profile.json")

### Risk Distribution
- Critical Issues: ${critical_count}
- High Risk Issues: ${high_count}
- Exposed Cloud Resources: ${exposed_count}

## Detailed Findings

### Critical Issues Requiring Immediate Attention
$(grep "^CRITICAL:" "${risks}" 2>/dev/null || echo "None identified")

### High Risk Issues
$(grep "^HIGH:" "${risks}" 2>/dev/null || echo "None identified")

### Cloud Exposure
$(grep . "${exposure}" 2>/dev/null || echo "No cloud storage found")

## Financial Impact Assessment
Planning ranges only: replace them with your own estimates before the report leaves the team.

### Immediate Remediation Costs
- Critical issue remediation: \$$(( critical_count * 50000 )) - \$$(( critical_count * 100000 ))
- High risk remediation: \$$(( high_count * 25000 )) - \$$(( high_count * 50000 ))
- Cloud security implementation: \$75,000 - \$150,000

### Ongoing Security Investment
- Security team augmentation: \$300,000 - \$500,000/year
- Tool and platform costs: \$100,000 - \$250,000/year
- Compliance and audit: \$50,000 - \$150,000/year

## Recommendations

### Pre-Acquisition Requirements
1. Mandate immediate patching of critical vulnerabilities
2. Require cloud security audit and remediation
3. Negotiate price adjustment based on security debt

### Post-Acquisition 30-Day Plan
1. Implement emergency security controls
2. Conduct penetration testing
3. Deploy security monitoring
4. Establish incident response procedures

### 90-Day Security Roadmap
1. Complete vulnerability remediation
2. Implement zero-trust architecture
3. Deploy advanced threat detection
4. Achieve compliance certifications
EOF
    
    echo "[+] Security assessment complete. Score: ${score}/100"
    echo "    Report: ${findings}"
}

security_scoring
```

---

## SCENARIO 3: Bug Bounty - Efficient Target Mapping
**Maximize coverage while respecting scope**

### Intelligent Target Discovery

Maps a bug bounty program's in-scope attack surface, drops anything out of scope, flags the hosts most worth testing first, and writes a test plan with ready-to-run nuclei commands.

**You need:** [subfinder](/tools/subfinder), [httpx](/tools/httpx), `jq` and `curl`. [Amass](/tools/amass) adds more subdomains when installed. The test plan's commands use [nuclei](/tools/nuclei).

**How to use it:**

1. [Download bug_bounty_recon.sh](/scripts/bug_bounty_recon.sh) (or copy it from the code block below), then make it executable: `chmod +x bug_bounty_recon.sh`
2. Copy the program's scope into a text file, one entry per line:
   - `*.example.com` or `example.com`: in scope, with its subdomains
   - `!admin.example.com`: one host out of scope
   - `!*.internal.example.com`: a host and its subdomains out of scope
   - IP ranges and other entries are ignored, so test those by hand
3. Run it with the program name and the scope file. For example: `./bug_bounty_recon.sh acme scope.txt`
4. Open `TEST_PLAN.md` in the `bugbounty_<program>_<timestamp>` folder. In-scope hosts are in `recon/`, and `targets/` groups the live ones by technology.

Probing is limited to 10 requests per second by default. Set `RATE_LIMIT` to match the program's rules, for example `RATE_LIMIT=5 ./bug_bounty_recon.sh acme scope.txt`.

```bash
#!/bin/bash
# BUG BOUNTY INTELLIGENT RECON
# Stay inside the program's scope and follow its rules, including rate limits
PROGRAM="$1"
SCOPE_FILE="$2"  # In-scope domains, plus !-prefixed out-of-scope hosts
RATE_LIMIT="${RATE_LIMIT:-10}"  # Requests per second for httpx and nuclei

if [ -z "$PROGRAM" ] || [ ! -s "$SCOPE_FILE" ]; then
    echo "Usage: $0 <program> <scope-file>" >&2
    exit 1
fi
for tool in subfinder httpx jq curl; do
    command -v "$tool" &>/dev/null || { echo "Error: Missing required tool: $tool" >&2; exit 1; }
done

# Smart subdomain enumeration with scope validation
bug_bounty_recon() {
    local BB_DIR
    BB_DIR="bugbounty_${PROGRAM}_$(date +%Y%m%d_%H%M%S)"
    mkdir -p "${BB_DIR}"/{recon,targets,payloads,reports}
    
    # Parse scope rules
    parse_scope() {
        echo "[+] Parsing scope rules..."
        
        # In scope: domain names, with any "*." removed (IPs and CIDRs skipped)
        grep -E '^(\*\.)?[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' "${SCOPE_FILE}" | \
            sed 's/^\*\.//' | tr 'A-Z' 'a-z' | sort -u > "${BB_DIR}/in_scope.txt"
        
        # Out of scope: each !-entry becomes an exact-match regex, and a
        # "!*.name" entry also matches every subdomain of name
        grep '^!' "${SCOPE_FILE}" | sed 's/^!//' | tr 'A-Z' 'a-z' | \
            sed -e 's/\./\\./g' -e 's/^\*\\\./(.*\\.)?/' -e 's/^/^/' -e 's/$/$/' \
            > "${BB_DIR}/out_scope.txt"
    }
    
    # Subdomain discovery, filtered to the domain and to the program's scope
    smart_enumeration() {
        local domain="$1"
        local domain_re="${domain//./\\.}"
        
        echo "[+] Smart enumeration for ${domain}"
        
        {
            subfinder -d "${domain}" -all -silent < /dev/null
            if command -v amass &>/dev/null; then
                amass enum -d "${domain}" < /dev/null > /dev/null
                amass subs -names -nocolor -d "${domain}"
            fi
            # crt.sh is often slow or down; a failed lookup must not stop the others
            curl -s --max-time 120 "https://crt.sh/?q=%25.${domain}&output=json" | \
                jq -r '.[].name_value' 2>/dev/null
        } | tr 'A-Z' 'a-z' | tr -s ' \t' '\n' | sed 's/^\*\.//' | \
            grep -E "^([a-z0-9_-]+\.)*${domain_re}$" | \
            grep -vEf "${BB_DIR}/out_scope.txt" | sort -u > "${BB_DIR}/recon/${domain}_subdomains.txt"
    }
    
    # Identify high-value targets
    find_interesting_targets() {
        echo "[+] Identifying high-value targets..."
        
        # Name parts that often lead to vulnerabilities
        local interesting_patterns=(
            "api" "admin" "dashboard" "portal" "upload" "dev" "test" "staging"
            "uat" "beta" "demo" "internal" "secure" "private" "auth" "oauth"
            "sso" "login" "signin" "register" "account" "user" "profile"
            "payment" "checkout" "cart" "shop" "store" "blog" "forum"
            "search" "download" "file" "document" "backup" "db" "database"
            "mysql" "postgres" "mongo" "redis" "elastic" "graphql" "rest"
            "v1" "v2" "v3" "mobile" "ios" "android" "cdn" "static" "media"
        )
        local patterns
        patterns=$(IFS='|'; echo "${interesting_patterns[*]}")
        
        # A pattern must be a whole part of the name ("api.", "dev-api.", "api2.")
        # that comes before the program's domain, so "api" does not match "rapid",
        # "v1" does not match "dev1", and a domain such as shop.example does not
        # make every one of its hosts match "shop"
        for file in "${BB_DIR}/recon/"*_subdomains.txt; do
            local domain_re
            domain_re=$(basename "$file" _subdomains.txt | sed 's/\./\\./g')
            grep -E "(^|[.-])(${patterns})[0-9]*([.-].*)?\.${domain_re}$" "$file"
        done | sort -u > "${BB_DIR}/targets/high_value.txt"
    }
    
    # Technology-based targeting
    technology_targeting() {
        echo "[+] Profiling technology for targeted testing..."
        
        cat "${BB_DIR}/recon/"*_subdomains.txt | sort -u | \
            httpx -silent -tech-detect -status-code -rate-limit "${RATE_LIMIT}" -json \
            > "${BB_DIR}/targets/httpx.json"
        jq -r 'select(.tech != null) | "\(.url) TECH:\(.tech | join(","))"' \
            "${BB_DIR}/targets/httpx.json" > "${BB_DIR}/targets/tech_profile.txt"
        
        # Group by technology for specialized testing. httpx reports technologies
        # as "Name" or "Name:version", so match on the name
        group() {
            jq -r --arg re "$1" 'select(any(.tech[]?; test($re))) | .url' \
                "${BB_DIR}/targets/httpx.json" > "${BB_DIR}/targets/$2.txt"
        }
        group '^WordPress(:|$)' wordpress
        group '^PHP(:|$)' php
        group '^(Microsoft ASP\.NET|IIS)(:|$)' aspnet
        group '^(Java|Apache Tomcat|Jetty|Spring|JBoss Application Server)(:|$)' java
        group '^(Node\.js|Express|Next\.js|Nuxt\.js)(:|$)' nodejs
    }
    
    # Generate testing strategy
    generate_test_plan() {
        cat > "${BB_DIR}/TEST_PLAN.md" << EOF
# Bug Bounty Test Plan
**Program:** ${PROGRAM}
**Generated:** $(date)

## Target Statistics
- Total in-scope subdomains: $(cat "${BB_DIR}/recon/"*_subdomains.txt | sort -u | wc -l)
- Live web services: $(wc -l < "${BB_DIR}/targets/httpx.json")
- High-value targets: $(wc -l < "${BB_DIR}/targets/high_value.txt")
- WordPress sites: $(wc -l < "${BB_DIR}/targets/wordpress.txt")
- PHP applications: $(wc -l < "${BB_DIR}/targets/php.txt")

## Testing Priority
Run these from the \`${BB_DIR}\` folder. Template paths follow the current
nuclei-templates layout, where web templates live under \`http/\`.

### Phase 1: High-Value Targets (First 2 hours)
Focus on authentication, authorization, and API endpoints
\`\`\`bash
nuclei -l targets/high_value.txt -t http/exposures/apis/ -t http/vulnerabilities/ -rl ${RATE_LIMIT}
\`\`\`

### Phase 2: Technology-Specific (Next 2 hours)
Target known vulnerabilities in identified technologies
\`\`\`bash
# WordPress specific
nuclei -l targets/wordpress.txt -t http/vulnerabilities/wordpress/ -rl ${RATE_LIMIT}

# Generic web vulnerabilities
cut -d' ' -f1 targets/tech_profile.txt | nuclei -t http/cves/ -t http/vulnerabilities/ -rl ${RATE_LIMIT}
\`\`\`

### Phase 3: Comprehensive Testing (Remaining time)
Systematic testing of all endpoints with the default templates
\`\`\`bash
jq -r .url targets/httpx.json | nuclei -rl ${RATE_LIMIT}
\`\`\`

## Payload Suggestions

### XSS Payloads
- Reflected: \`<script>alert(document.domain)</script>\`
- DOM-based: \`#<img src=x onerror=alert(1)>\`
- Stored: \`<svg onload=alert(1)>\`

### SQL Injection
- Error-based: \`' OR '1'='1\`
- Time-based: \`'; WAITFOR DELAY '00:00:05'--\`
- Union-based: \`' UNION SELECT NULL--\`

### Command Injection
- Basic: \`; ls -la\`
- Encoded: \`%3B%20ls%20-la\`
- Chained: \`|| whoami\`
EOF
    }
    
    # Execute reconnaissance workflow
    parse_scope
    
    while IFS= read -r domain; do
        smart_enumeration "$domain" &
        [ "$(jobs -r | wc -l)" -ge 10 ] && wait -n
    done < "${BB_DIR}/in_scope.txt"
    wait
    
    find_interesting_targets
    technology_targeting
    generate_test_plan
    
    echo "[+] Bug bounty recon complete. See ${BB_DIR}/TEST_PLAN.md"
}

bug_bounty_recon
```

---

## SCENARIO 4: Compliance Audit - Evidence Collection
**Automated evidence gathering for compliance requirements**

### SOC2/PCI-DSS Evidence Collection

Collects dated, hashed evidence for the internet-facing controls auditors most often ask about: an asset inventory, security headers, TLS configuration and certificates, and authentication endpoints. It records what is observable from outside; it does not replace evidence from inside the environment.

**You need:** [subfinder](/tools/subfinder), [httpx](/tools/httpx), `jq` and `curl`. [testssl.sh](/tools/testsslsh) is optional: with it the TLS check is more thorough, and without it the script uses `openssl`.

**How to use it:**

1. [Download compliance_audit.sh](/scripts/compliance_audit.sh) (or copy it from the code block below), then make it executable: `chmod +x compliance_audit.sh`
2. List the root domains you are authorized to assess in a text file, one per line. Subdomains are found for you.
3. Run it with the company name, the domains file and, optionally, the framework (SOC2 by default, or PCI-DSS or HIPAA). The framework only labels the output; the checks are the same. For example: `./compliance_audit.sh "Example Corp" domains.txt PCI-DSS`
4. Open `reports/<framework>_evidence_summary.md` in the dated output folder, for example `compliance_PCI-DSS_20261209/`. It lists services missing security headers, services still offering TLS 1.0 or 1.1, certificate expiry dates, and login pages. The raw evidence is in `evidence/`, and `sha256sum -c reports/evidence_manifest.sha256`, run inside the folder, shows whether any of it changed after collection.

"MFA indicator not seen" does not mean a login has no MFA: many sites ask for the second factor only after the password, so check those by hand.

```bash
#!/bin/bash
# COMPLIANCE EVIDENCE COLLECTION
# Only collect evidence for domains you own or are authorized to assess
COMPANY="$1"
DOMAINS_FILE="$2"              # In-scope root domains, one per line
COMPLIANCE_TYPE="${3:-SOC2}"   # SOC2, PCI-DSS, HIPAA, etc.

compliance_audit() {
    local AUDIT_DIR
    AUDIT_DIR="compliance_${COMPLIANCE_TYPE}_$(date +%Y%m%d)"
    mkdir -p "${AUDIT_DIR}"/{evidence/tls,reports}
    
    # Asset inventory: the in-scope domains, their subdomains, and what serves HTTP(S)
    discover_assets() {
        echo "[+] Building asset inventory..."
        
        # < /dev/null: subfinder and httpx also read stdin, and would wait forever in cron
        { cat "$DOMAINS_FILE"; subfinder -dL "$DOMAINS_FILE" -all -silent < /dev/null; } | \
            sort -u > "${AUDIT_DIR}/evidence/hosts.txt"
        httpx -l "${AUDIT_DIR}/evidence/hosts.txt" -silent -no-color < /dev/null | \
            sort -u > "${AUDIT_DIR}/evidence/live_hosts.txt"
        
        echo "    $(wc -l < "${AUDIT_DIR}/evidence/hosts.txt") hosts," \
             "$(wc -l < "${AUDIT_DIR}/evidence/live_hosts.txt") web services"
    }
    
    # Security header validation
    check_security_headers() {
        echo "[+] Validating security headers..."
        
        local urls_file="$1"
        local report="${AUDIT_DIR}/evidence/security_headers.csv"
        
        # X-XSS-Protection is not checked: browsers have removed the filter it
        # controlled, and current guidance is to omit it or set it to 0
        echo "URL,HSTS,CSP,X-Frame-Options,X-Content-Type-Options,Score" > "$report"
        
        while IFS= read -r url; do
            local headers row="$url" score=0
            headers=$(curl -sI "$url" --max-time 10)
            if [ -z "$headers" ]; then
                echo "${url},unreachable,,,,0/100" >> "$report"
                continue
            fi
            
            # Each header present earns 25 points
            for header in strict-transport-security content-security-policy \
                          x-frame-options x-content-type-options; do
                if grep -qi "^${header}:" <<< "$headers"; then
                    row+=",yes"; ((score+=25))
                else
                    row+=",no"
                fi
            done
            echo "${row},${score}/100" >> "$report"
        done < "$urls_file"
    }
    
    # SSL/TLS configuration audit
    ssl_audit() {
        echo "[+] Auditing SSL/TLS configurations..."
        
        local urls_file="$1"
        local report="${AUDIT_DIR}/evidence/ssl_audit.json"
        
        # host[:port] of every HTTPS service
        grep '^https://' "$urls_file" | sed -E 's#^https://##; s#/.*##' | sort -u | \
        while IFS= read -r target; do
            local host="${target%%:*}" port="${target##*:}"
            [ "$port" = "$target" ] && port=443
            local raw="${AUDIT_DIR}/evidence/tls/${host}_${port}"
            
            # testssl.sh gives the fuller picture; fall back to openssl without it,
            # or when its scan fails
            if command -v testssl.sh &>/dev/null; then
                testssl.sh --quiet --warnings off --color 0 --protocols --server-defaults \
                    --jsonfile-pretty "${raw}.json" "${host}:${port}" < /dev/null &> /dev/null
            fi
            if jq -e '.scanResult[0].protocols' "${raw}.json" &>/dev/null; then
                jq --arg host "$host" --arg port "$port" '.scanResult[0] | {
                        host: $host, port: ($port | tonumber), tool: "testssl.sh",
                        protocols_offered: [.protocols[] | select((.id | test("^(SSL|TLS)")) and (.finding | startswith("offered"))) | .id],
                        cert_expires: ([.serverDefaults[] | select(.id | startswith("cert_notAfter")) | .finding][0])
                    }' "${raw}.json"
            else
                rm -f "${raw}.json"
                # Read the certificate, then probe each protocol version
                echo | openssl s_client -connect "${host}:${port}" -servername "$host" 2>/dev/null | \
                    openssl x509 -noout -subject -issuer -enddate > "${raw}.cert.txt" 2>/dev/null
                local offered=()
                for proto in tls1 tls1_1 tls1_2 tls1_3; do
                    # SECLEVEL=0 lets this client try legacy versions it would otherwise refuse
                    echo | openssl s_client -connect "${host}:${port}" -servername "$host" \
                        -"$proto" -cipher 'DEFAULT:@SECLEVEL=0' &>/dev/null && offered+=("$proto")
                done
                jq -n --arg host "$host" --arg port "$port" \
                    --arg expires "$(sed -n 's/^notAfter=//p' "${raw}.cert.txt")" \
                    '{host: $host, port: ($port | tonumber), tool: "openssl",
                      protocols_offered: $ARGS.positional, cert_expires: $expires}' \
                    --args "${offered[@]}"
            fi
        done | jq -s '.' > "$report"
    }
    
    # Access control evidence
    access_control_audit() {
        echo "[+] Collecting access control evidence..."
        
        # Find all authentication endpoints
        httpx -l "${AUDIT_DIR}/evidence/live_hosts.txt" -silent -no-color \
            -path "/login,/signin,/auth,/api/auth,/user/login,/admin" \
            -status-code -title -match-regex "(?i)(log ?in|sign ?in|password)" \
            -o "${AUDIT_DIR}/evidence/auth_endpoints.txt" < /dev/null > /dev/null
        
        # Test for MFA indicators. A login page often asks for the second factor
        # only after the password, so "not seen" is not evidence of no MFA.
        local report="${AUDIT_DIR}/evidence/mfa_indicators.csv"
        echo "URL,MFA indicator" > "$report"
        while IFS= read -r line; do
            local url="${line%% *}"
            if curl -sL "$url" --max-time 10 | \
                grep -qiE "two-factor|2fa|multi-factor|mfa|one-time (pass)?code|authenticator|webauthn|passkey"; then
                echo "${url},seen" >> "$report"
            else
                echo "${url},not seen" >> "$report"
            fi
        done < "${AUDIT_DIR}/evidence/auth_endpoints.txt"
    }
    
    # Evidence summary for the auditor
    generate_report() {
        echo "[+] Generating evidence summary..."
        
        local ev="${AUDIT_DIR}/evidence"
        none_if_empty() { grep . || echo "- None"; }
        local report="${AUDIT_DIR}/reports/${COMPLIANCE_TYPE}_evidence_summary.md"
        
        cat > "$report" << EOF
# ${COMPLIANCE_TYPE} External Evidence Summary
**Company:** ${COMPANY}
**Collected:** $(date -u +%Y-%m-%dT%H:%M:%SZ)
**Collector:** $(whoami)@$(hostname)

## Asset Inventory
- Hosts in scope: $(wc -l < "${ev}/hosts.txt")
- Web services: $(wc -l < "${ev}/live_hosts.txt")

## Security Headers
Services missing at least one header:
$(awk -F, 'NR > 1 && $NF != "100/100" {print "- " $1 " (" $NF ")"}' "${ev}/security_headers.csv" | none_if_empty)

## Encryption in Transit
Services offering TLS 1.0 or 1.1:
$(jq -r '.[] | select(.protocols_offered | map(ascii_downcase | gsub("[._]"; "")) | any(. == "tls1" or . == "tls11")) | "- \(.host):\(.port)"' "${ev}/ssl_audit.json" | none_if_empty)

Certificate expiry:
$(jq -r '.[] | "- \(.host):\(.port): \(.cert_expires)"' "${ev}/ssl_audit.json")

## Access Control
Authentication endpoints found: $(wc -l < "${ev}/auth_endpoints.txt")
$(awk -F, 'NR > 1 {print "- " $1 ": MFA indicator " $2}' "${ev}/mfa_indicators.csv" | none_if_empty)

## Evidence Files
SHA-256 hashes are in \`evidence_manifest.sha256\`. Verify with
\`sha256sum -c reports/evidence_manifest.sha256\` from the audit directory.
EOF
        
        # Hash the evidence so later changes to it can be detected
        (cd "${AUDIT_DIR}" && find evidence -type f -print0 | sort -z | xargs -0 sha256sum) \
            > "${AUDIT_DIR}/reports/evidence_manifest.sha256"
    }
    
    # Execute evidence collection
    discover_assets
    check_security_headers "${AUDIT_DIR}/evidence/live_hosts.txt"
    ssl_audit "${AUDIT_DIR}/evidence/live_hosts.txt"
    access_control_audit
    generate_report
    
    echo "[+] Evidence collected. See ${AUDIT_DIR}/reports/${COMPLIANCE_TYPE}_evidence_summary.md"
}

if [ -z "$COMPANY" ] || [ ! -s "$DOMAINS_FILE" ]; then
    echo "Usage: $0 <company> <domains-file> [SOC2|PCI-DSS|HIPAA]" >&2
    exit 1
fi
compliance_audit
```
