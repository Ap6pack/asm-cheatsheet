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
