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
