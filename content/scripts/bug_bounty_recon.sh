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
Systematic testing of all endpoints with the default templates, leaving out
anything that fuzzes or could disrupt the service
\`\`\`bash
jq -r .url targets/httpx.json | nuclei -exclude-tags dos,intrusive,fuzz -rl ${RATE_LIMIT}
\`\`\`

## Before Manual Testing
- Re-read the program's rules: excluded vulnerability classes, banned techniques
  (often denial of service, social engineering and automated form submission) and any
  request-rate limit.
- Use the test accounts the program provides, never real users' data.
- Prefer payloads that prove impact without side effects: a benign marker string for
  XSS, a boolean comparison rather than a time delay for SQL injection.
- Follow the OWASP Web Security Testing Guide for methodology, and stop and report as
  soon as you can demonstrate a finding.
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
