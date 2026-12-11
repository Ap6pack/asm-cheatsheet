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
