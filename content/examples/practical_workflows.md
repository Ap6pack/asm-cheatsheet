# Practical ASM Workflows

This document provides step-by-step procedures for common ASM scenarios, from basic discovery to advanced enterprise implementations.

## Workflow Index

| Workflow | Difficulty | Time | Use Case |
|----------|------------|------|----------|
| [New Domain Assessment](#new-domain-assessment) | Beginner | 30 min | Initial security review |
| [Continuous Monitoring Setup](#continuous-monitoring-setup) | Intermediate | 2 hours | Ongoing surveillance |
| [Incident Response Investigation](#incident-response-investigation) | Intermediate | 1 hour | Security incident analysis |
| [Merger & Acquisition Due Diligence](#merger--acquisition-due-diligence) | Advanced | 4-8 hours | M&A security assessment |
| [Bug Bounty Reconnaissance](#bug-bounty-reconnaissance) | Intermediate | 1-2 hours | Ethical hacking preparation |
| [Cloud Migration Assessment](#cloud-migration-assessment) | Advanced | 3-6 hours | Pre-migration security review |
| [Subdomain Takeover Sweep](#subdomain-takeover-sweep) | Intermediate | 45 min | Find dangling DNS before attackers do |

---

## New Domain Assessment

**Scenario:** Your organization has acquired a new domain or you need to assess a domain's security posture.

**Difficulty:** Beginner  
**Time Required:** 30 minutes  
**Prerequisites:** Basic ASM tools installed  
**Output:** Comprehensive security assessment report

### Step 1: Initial Information Gathering (5 minutes)

```bash
# CRITICAL: Verify authorization before proceeding
echo "AUTHORIZATION VERIFICATION"
echo "Do you own or have written permission to assess this domain? (y/N)"
read -r auth_response
if [[ ! "$auth_response" =~ ^[Yy]$ ]]; then
    echo "Error: Assessment aborted - Authorization required"
    exit 1
fi

# Set up environment
DOMAIN="target.com"
SCAN_DATE=$(date +%Y%m%d_%H%M%S)
WORKDIR="domain_assessment_${DOMAIN}_${SCAN_DATE}"

# Validate domain format
if [[ ! "$DOMAIN" =~ ^[a-zA-Z0-9][a-zA-Z0-9-]{1,61}[a-zA-Z0-9]\.[a-zA-Z]{2,}$ ]]; then
    echo "Error: Invalid domain format: $DOMAIN"
    exit 1
fi

mkdir -p "$WORKDIR" || { echo "Error: Failed to create working directory"; exit 1; }
cd "$WORKDIR" || { echo "Error: Failed to change to working directory"; exit 1; }

# Document the assessment
cat > assessment_log.txt << EOF
Domain Assessment: $DOMAIN
Started: $(date)
Operator: $(whoami)
Purpose: Initial security assessment
Authorization: Verified $(date)
EOF

echo "Assessment setup completed for: $DOMAIN"
```

### Step 2: Passive Reconnaissance (10 minutes)

```bash
echo "=== PHASE 1: PASSIVE RECONNAISSANCE ===" | tee -a assessment_log.txt

# Subdomain discovery from multiple sources (PASSIVE ONLY for safety)
echo "[+] Discovering subdomains (passive reconnaissance)..." | tee -a assessment_log.txt

# Check if tools are available
if ! command -v subfinder &> /dev/null; then
    echo "Warning: subfinder not found, skipping..." | tee -a assessment_log.txt
else
    echo "   Running subfinder..." | tee -a assessment_log.txt
    subfinder -d "$DOMAIN" -all -silent > subdomains_subfinder.txt || echo "Warning: subfinder failed" | tee -a assessment_log.txt
fi

if ! command -v amass &> /dev/null; then
    echo "Warning: amass not found, skipping..." | tee -a assessment_log.txt
else
    echo "   Running amass (passive only)..." | tee -a assessment_log.txt
    # Use passive only to avoid triggering security alerts
    { amass enum -d "$DOMAIN" > /dev/null && \
        amass subs -names -d "$DOMAIN" -o subdomains_amass.txt; } || echo "Warning: amass failed" | tee -a assessment_log.txt
fi

# Certificate transparency search
echo "[+] Searching certificate transparency logs..." | tee -a assessment_log.txt
curl -s "https://crt.sh/?q=%.${DOMAIN}&output=json" | \
jq -r '.[].name_value' | sort -u > subdomains_ct.txt

# Combine and deduplicate
cat subdomains_*.txt | sort -u > all_subdomains.txt
SUBDOMAIN_COUNT=$(wc -l < all_subdomains.txt)
echo "   Found $SUBDOMAIN_COUNT unique subdomains" | tee -a assessment_log.txt

# WHOIS information
echo "[+] Gathering WHOIS data..." | tee -a assessment_log.txt
whois "$DOMAIN" > whois_info.txt
```

### Step 3: Active Discovery (10 minutes)

```bash
echo "=== PHASE 2: ACTIVE DISCOVERY ===" | tee -a assessment_log.txt

# Live host detection with rate limiting
echo "[+] Identifying live hosts (with rate limiting)..." | tee -a assessment_log.txt

if [[ ! -f "all_subdomains.txt" ]] || [[ ! -s "all_subdomains.txt" ]]; then
    echo "Error: No subdomains found to test" | tee -a assessment_log.txt
    exit 1
fi

SUBDOMAIN_COUNT=$(wc -l < all_subdomains.txt)
if [[ $SUBDOMAIN_COUNT -gt 100 ]]; then
    echo "Warning: $SUBDOMAIN_COUNT subdomains found. This may take a while and could trigger rate limiting." | tee -a assessment_log.txt
    echo "Consider reducing scope or using slower rate limiting. Continue? (y/N)"
    read -r continue_response
    if [[ ! "$continue_response" =~ ^[Yy]$ ]]; then
        echo "Assessment paused. Review subdomain list and restart if needed." | tee -a assessment_log.txt
        exit 0
    fi
fi

if ! command -v httpx &> /dev/null; then
    echo "Error: httpx not found - required for live host detection" | tee -a assessment_log.txt
    exit 1
fi

# Use rate limiting to be respectful
httpx -l all_subdomains.txt -silent -status-code -title -tech-detect -rate-limit 10 > live_hosts.txt || {
    echo "Error: httpx failed" | tee -a assessment_log.txt
    exit 1
}

LIVE_COUNT=$(wc -l < live_hosts.txt)
echo "   Found $LIVE_COUNT live hosts" | tee -a assessment_log.txt

# httpx writes URLs (https://host:8443 [200] ...), but nmap -iL needs hostnames:
# keep the first field and strip the scheme, port, and path
cut -d' ' -f1 live_hosts.txt | sed -E 's#^[a-z]+://##; s#[:/].*$##' | sort -u > live_hostnames.txt

# Port scanning on live hosts (with safety checks)
echo "[+] Scanning for open ports (respectful timing)..." | tee -a assessment_log.txt

if [[ $LIVE_COUNT -eq 0 ]]; then
    echo "Warning: No live hosts found - skipping port scanning" | tee -a assessment_log.txt
else
    if [[ $LIVE_COUNT -gt 20 ]]; then
        echo "Warning: $LIVE_COUNT live hosts found. Port scanning may take significant time." | tee -a assessment_log.txt
        echo "Consider reducing scope. Continue with port scanning? (y/N)"
        read -r port_scan_response
        if [[ ! "$port_scan_response" =~ ^[Yy]$ ]]; then
            echo "Port scanning skipped by user choice" | tee -a assessment_log.txt
        else
            # Use respectful timing to avoid overwhelming targets
            echo "   Running respectful port scan..." | tee -a assessment_log.txt
            nmap -iL live_hostnames.txt --top-ports 100 -T2 --max-rate 50 -oN port_scan.txt || {
                echo "Warning: Port scan failed or interrupted" | tee -a assessment_log.txt
            }
        fi
    else
        # Smaller scope - proceed with caution
        echo "   Running port scan on $LIVE_COUNT hosts..." | tee -a assessment_log.txt
        nmap -iL live_hostnames.txt --top-ports 100 -T2 --max-rate 50 -oN port_scan.txt || {
            echo "Warning: Port scan failed" | tee -a assessment_log.txt
        }
    fi

    # Service fingerprinting (only if port scan succeeded)
    if [[ -f "port_scan.txt" ]] && grep -q "open" port_scan.txt; then
        echo "[+] Fingerprinting services on open ports..." | tee -a assessment_log.txt
        nmap -iL live_hostnames.txt -sV --top-ports 50 -T2 --max-rate 25 -oN service_scan.txt || {
            echo "Warning: Service fingerprinting failed" | tee -a assessment_log.txt
        }
    else
        echo "Warning: No open ports found or port scan failed - skipping service fingerprinting" | tee -a assessment_log.txt
    fi
fi
```

### Step 4: Visual Reconnaissance (5 minutes)

```bash
echo "=== PHASE 3: VISUAL RECONNAISSANCE ===" | tee -a assessment_log.txt

# Take screenshots (with error handling)
echo "[+] Capturing screenshots..." | tee -a assessment_log.txt

if [[ $LIVE_COUNT -eq 0 ]]; then
    echo "Warning: No live hosts found - skipping screenshots" | tee -a assessment_log.txt
    SCREENSHOT_COUNT=0
else
    if ! command -v gowitness &> /dev/null; then
        echo "Warning: gowitness not found - skipping screenshots" | tee -a assessment_log.txt
        SCREENSHOT_COUNT=0
    else
        # Create screenshots directory
        mkdir -p screenshots
        
        # Add delay between screenshots to be respectful
        echo "   Taking screenshots with delays (being respectful)..." | tee -a assessment_log.txt
        cut -d' ' -f1 live_hosts.txt | gowitness scan file -f - -s screenshots \
            --screenshot-format png --delay 2 --write-db --quiet || {
            echo "Warning: Screenshot capture failed or interrupted" | tee -a assessment_log.txt
        }
        
        SCREENSHOT_COUNT=$(ls screenshots/*.png 2>/dev/null | wc -l)
        echo "   Captured $SCREENSHOT_COUNT screenshots" | tee -a assessment_log.txt
        
        # Generate visual report if screenshots were taken
        if [[ $SCREENSHOT_COUNT -gt 0 ]]; then
            gowitness report generate --zip-name gowitness-report.zip || echo "Warning: Report generation failed" | tee -a assessment_log.txt
        fi
    fi
fi
```

### Step 5: Analysis and Reporting

```bash
echo "=== PHASE 4: ANALYSIS ===" | tee -a assessment_log.txt

# Identify interesting findings
echo "[+] Analyzing findings..." | tee -a assessment_log.txt

# Look for admin panels
grep -i "admin\|login\|dashboard\|panel" live_hosts.txt > interesting_hosts.txt

# Check for common vulnerable services
grep -E "(jenkins|gitlab|jira|confluence|phpmyadmin)" live_hosts.txt >> interesting_hosts.txt

# Look for development/staging environments
grep -E "(dev|test|staging|uat)" all_subdomains.txt > dev_environments.txt

# Generate summary report
cat > assessment_summary.md << EOF
# Domain Assessment Summary: $DOMAIN

**Assessment Date:** $(date)  
**Total Subdomains:** $SUBDOMAIN_COUNT  
**Live Hosts:** $LIVE_COUNT  
**Screenshots:** $SCREENSHOT_COUNT  

## Key Findings

### Subdomains of Interest
$(cat dev_environments.txt | head -10)

### Potentially Sensitive Services
$(cat interesting_hosts.txt)

### Open Ports Summary
$(grep "open" port_scan.txt | cut -d'/' -f1 | sort -n | uniq -c | sort -nr | head -10)

## Recommendations

1. **IMMEDIATE**: Review all development/staging environments for public exposure
2. **HIGH PRIORITY**: Implement proper access controls on admin interfaces
3. **SECURITY**: Ensure all services are running latest versions
4. **PROTECTION**: Consider implementing a Web Application Firewall (WAF)
5. **MONITORING**: Set up continuous monitoring for new assets
6. **COMPLIANCE**: Ensure all findings comply with security policies

## Next Steps

1. **Detailed vulnerability assessment** of high-priority hosts (with proper authorization)
2. **Implementation of continuous monitoring** with appropriate rate limiting
3. **Security configuration review** of all discovered services
4. **Responsible disclosure** of any security issues found
5. **Documentation** of all remediation efforts

## Important Reminders

- All scanning was performed with proper authorization
- Rate limiting was used to avoid overwhelming target systems
- No exploitation attempts were made
- All findings should be reported through proper channels
- Follow-up assessments require renewed authorization
EOF

echo "Assessment completed! Check assessment_summary.md for results"
```

---

## Continuous Monitoring Setup

**Scenario:** Establish ongoing monitoring for changes in your attack surface.

**Difficulty:** Intermediate  
**Time Required:** 2 hours  
**Prerequisites:** Intermediate ASM knowledge  
**Output:** Automated monitoring system with alerting

### Step 1: Infrastructure Setup (30 minutes)

```bash
# Create monitoring directory structure
mkdir -p asm_monitoring/{scripts,data,logs,reports}
cd asm_monitoring

# Create configuration file
cat > config.conf << EOF
# ASM Monitoring Configuration
DOMAINS="example.com,subsidiary.com,partner.com"
SCAN_INTERVAL="6h"
ALERT_EMAIL="security@company.com"
SLACK_WEBHOOK="https://hooks.slack.com/services/YOUR/WEBHOOK/URL"
RETENTION_DAYS="90"
EOF

# Create domains list
echo "example.com" > data/domains.txt
echo "subsidiary.com" >> data/domains.txt
echo "partner.com" >> data/domains.txt
```

### Step 2: Baseline Establishment (45 minutes)

```bash
# Create baseline script
cat > scripts/establish_baseline.sh << 'EOF'
#!/bin/bash
source config.conf

TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BASELINE_DIR="data/baseline_$TIMESTAMP"

mkdir -p "$BASELINE_DIR"

while IFS= read -r domain; do
    echo "Establishing baseline for: $domain"
    
    # Subdomain discovery
    subfinder -d "$domain" -all -silent > "$BASELINE_DIR/${domain}_subdomains.txt"
    
    # Live host detection
    httpx -l "$BASELINE_DIR/${domain}_subdomains.txt" -silent -status-code -title > "$BASELINE_DIR/${domain}_live_hosts.txt"
    
    # Port scanning (nmap -iL needs hostnames, not httpx's URLs: strip scheme, port, path)
    cut -d' ' -f1 "$BASELINE_DIR/${domain}_live_hosts.txt" | sed -E 's#^[a-z]+://##; s#[:/].*$##' | sort -u \
        > "$BASELINE_DIR/${domain}_live_hostnames.txt"
    nmap -iL "$BASELINE_DIR/${domain}_live_hostnames.txt" --top-ports 100 -T4 -oN "$BASELINE_DIR/${domain}_ports.txt"
    
    # Screenshots
    mkdir -p "$BASELINE_DIR/${domain}_screenshots"
    cut -d' ' -f1 "$BASELINE_DIR/${domain}_live_hosts.txt" | \
        gowitness scan file -f - -s "$BASELINE_DIR/${domain}_screenshots" --quiet
    
done < data/domains.txt

# Create symlink to latest baseline
ln -sfn "$BASELINE_DIR" data/baseline_latest

echo "Baseline established: $BASELINE_DIR"
EOF

chmod +x scripts/establish_baseline.sh
./scripts/establish_baseline.sh
```

### Step 3: Change Detection Script (30 minutes)

```bash
# Create change detection script
cat > scripts/detect_changes.sh << 'EOF'
#!/bin/bash
source config.conf

TIMESTAMP=$(date +%Y%m%d_%H%M%S)
CURRENT_DIR="data/current_$TIMESTAMP"
BASELINE_DIR="data/baseline_latest"
CHANGES_DIR="data/changes_$TIMESTAMP"

mkdir -p "$CURRENT_DIR" "$CHANGES_DIR"

while IFS= read -r domain; do
    echo "Scanning $domain for changes..."
    
    # Current scan
    subfinder -d "$domain" -all -silent > "$CURRENT_DIR/${domain}_subdomains.txt"
    httpx -l "$CURRENT_DIR/${domain}_subdomains.txt" -silent -status-code -title > "$CURRENT_DIR/${domain}_live_hosts.txt"
    
    # Compare with baseline
    if [ -f "$BASELINE_DIR/${domain}_subdomains.txt" ]; then
        # New subdomains
        comm -13 <(sort "$BASELINE_DIR/${domain}_subdomains.txt") <(sort "$CURRENT_DIR/${domain}_subdomains.txt") > "$CHANGES_DIR/${domain}_new_subdomains.txt"
        
        # Removed subdomains
        comm -23 <(sort "$BASELINE_DIR/${domain}_subdomains.txt") <(sort "$CURRENT_DIR/${domain}_subdomains.txt") > "$CHANGES_DIR/${domain}_removed_subdomains.txt"
        
        # New live hosts
        comm -13 <(sort "$BASELINE_DIR/${domain}_live_hosts.txt") <(sort "$CURRENT_DIR/${domain}_live_hosts.txt") > "$CHANGES_DIR/${domain}_new_hosts.txt"
        
        # Generate change report
        if [ -s "$CHANGES_DIR/${domain}_new_subdomains.txt" ] || [ -s "$CHANGES_DIR/${domain}_new_hosts.txt" ]; then
            echo "CHANGES DETECTED for $domain" >> "$CHANGES_DIR/change_summary.txt"
            echo "New subdomains: $(wc -l < "$CHANGES_DIR/${domain}_new_subdomains.txt")" >> "$CHANGES_DIR/change_summary.txt"
            echo "New live hosts: $(wc -l < "$CHANGES_DIR/${domain}_new_hosts.txt")" >> "$CHANGES_DIR/change_summary.txt"
            echo "---" >> "$CHANGES_DIR/change_summary.txt"
        fi
    fi
    
done < data/domains.txt

# Send alerts if changes detected
if [ -f "$CHANGES_DIR/change_summary.txt" ]; then
    scripts/send_alert.sh "$CHANGES_DIR/change_summary.txt"
fi
EOF

chmod +x scripts/detect_changes.sh
```

### Step 4: Alerting System (15 minutes)

```bash
# Create alerting script
cat > scripts/send_alert.sh << 'EOF'
#!/bin/bash
source config.conf

CHANGE_FILE="$1"
TIMESTAMP=$(date)

if [ ! -f "$CHANGE_FILE" ]; then
    echo "No change file provided"
    exit 1
fi

# Email alert
if [ -n "$ALERT_EMAIL" ]; then
    mail -s "ASM Alert: Changes Detected - $TIMESTAMP" "$ALERT_EMAIL" < "$CHANGE_FILE"
fi

# Slack alert
if [ -n "$SLACK_WEBHOOK" ]; then
    CHANGES=$(cat "$CHANGE_FILE")
    curl -X POST -H 'Content-type: application/json' \
        --data "{\"text\":\"ASM Alert: Changes Detected\\n\`\`\`$CHANGES\`\`\`\"}" \
        "$SLACK_WEBHOOK"
fi

echo "Alert sent for changes: $CHANGE_FILE"
EOF

chmod +x scripts/send_alert.sh
```

### Step 5: Automation Setup

```bash
# Create cron job
cat > scripts/setup_cron.sh << 'EOF'
#!/bin/bash

# Add to crontab
(crontab -l 2>/dev/null; echo "0 */6 * * * cd $(pwd) && ./scripts/detect_changes.sh") | crontab -

echo "Cron job added: ASM monitoring every 6 hours"
EOF

chmod +x scripts/setup_cron.sh
./scripts/setup_cron.sh
```

---

## Incident Response Investigation

**Scenario:** A security incident has occurred and you need to quickly assess the attack surface for potential entry points.

**Difficulty:** Intermediate  
**Time Required:** 1 hour  
**Prerequisites:** Incident details, affected domains  
**Output:** Rapid attack surface assessment

### Step 1: Rapid Asset Discovery (15 minutes)

```bash
# Set up incident investigation
INCIDENT_ID="INC-2025-001"
AFFECTED_DOMAIN="compromised.com"
INVESTIGATION_DIR="incident_${INCIDENT_ID}_$(date +%Y%m%d_%H%M%S)"

mkdir -p "$INVESTIGATION_DIR"
cd "$INVESTIGATION_DIR"

# Document incident
cat > incident_details.txt << EOF
Incident ID: $INCIDENT_ID
Affected Domain: $AFFECTED_DOMAIN
Investigation Started: $(date)
Investigator: $(whoami)
EOF

# Rapid subdomain discovery
echo "Rapid asset discovery..."
subfinder -d "$AFFECTED_DOMAIN" -all -silent > subdomains.txt
amass enum -d "$AFFECTED_DOMAIN" -timeout 5 > /dev/null
amass subs -names -d "$AFFECTED_DOMAIN" -o subdomains_amass.txt

# Combine results
cat subdomains*.txt | sort -u > all_assets.txt
echo "Found $(wc -l < all_assets.txt) total assets"
```

### Step 2: Live Service Identification (15 minutes)

```bash
# Quick live host detection
echo "Identifying live services..."
httpx -l all_assets.txt -silent -status-code -title -tech-detect -threads 50 > live_services.txt

# Identify high-risk services
echo "Warning: Identifying high-risk services..."
grep -E "(admin|login|dashboard|api|dev|test|staging)" live_services.txt > high_risk_services.txt

# Check for common vulnerable applications
grep -iE "(jenkins|gitlab|jira|confluence|wordpress|drupal|phpmyadmin)" live_services.txt > vulnerable_apps.txt
```

### Step 3: Port and Service Analysis (20 minutes)

```bash
# httpx wrote URLs (https://host:8443 [200] ...), but nmap -iL needs hostnames:
# keep the first field and strip the scheme, port, and path
cut -d' ' -f1 live_services.txt | sed -E 's#^[a-z]+://##; s#[:/].*$##' | sort -u > live_hostnames.txt

# Fast port scan on live hosts
echo "Scanning critical ports..."
nmap -iL live_hostnames.txt -p 22,23,80,443,3389,5432,3306,1433,6379,9200 -T4 -oN critical_ports.txt

# Look for exposed databases and admin services
echo "Checking for exposed databases..."
nmap -iL live_hostnames.txt -p 3306,5432,1433,27017,6379,9200 -sV -T4 -oN database_scan.txt

# Check for remote access services
echo "Checking remote access services..."
nmap -iL live_hostnames.txt -p 22,23,3389,5900 -sV -T4 -oN remote_access.txt
```

### Step 4: Threat Correlation (10 minutes)

```bash
# Generate incident report
cat > incident_assessment.md << EOF
# Incident Response - Attack Surface Assessment

**Incident ID:** $INCIDENT_ID  
**Domain:** $AFFECTED_DOMAIN  
**Assessment Time:** $(date)

## Summary
- **Total Assets:** $(wc -l < all_assets.txt)
- **Live Services:** $(wc -l < live_services.txt)
- **High-Risk Services:** $(wc -l < high_risk_services.txt)
- **Potentially Vulnerable Apps:** $(wc -l < vulnerable_apps.txt)

## Critical Findings

### High-Risk Services
$(cat high_risk_services.txt)

### Potentially Vulnerable Applications
$(cat vulnerable_apps.txt)

### Exposed Databases
$(grep "open" database_scan.txt)

### Remote Access Points
$(grep "open" remote_access.txt)

## Immediate Actions Required

1. **Secure exposed admin interfaces**
2. **Review database access controls**
3. **Audit remote access services**
4. **Implement network segmentation**
5. **Enable additional monitoring**

## Investigation Notes
- Check logs for access to identified high-risk services
- Correlate with known attack patterns
- Review recent changes to exposed services
EOF

echo "Incident assessment completed: incident_assessment.md"
```

---

## Merger & Acquisition Due Diligence

**Scenario:** Your organization is acquiring another company and needs a comprehensive security assessment of their digital assets.

**Difficulty:** Advanced  
**Time Required:** 4-8 hours  
**Prerequisites:** Target company domains, advanced ASM skills  
**Output:** Comprehensive security due diligence report

### Step 1: Comprehensive Asset Discovery (2 hours)

```bash
# Set up M&A assessment
TARGET_COMPANY="AcquiredCorp"
DOMAINS="acquired.com,subsidiary.acquired.com"
MA_DIR="ma_assessment_${TARGET_COMPANY}_$(date +%Y%m%d)"

mkdir -p "$MA_DIR"/{discovery,analysis,reports,evidence}
cd "$MA_DIR"

# Create domain list
echo "$DOMAINS" | tr ',' '\n' > discovery/domains.txt

# Comprehensive subdomain discovery
while IFS= read -r domain; do
    echo "Comprehensive discovery for: $domain"
    
    # Multiple subdomain sources
    subfinder -d "$domain" -all -silent > "discovery/${domain}_subfinder.txt"
    amass enum -active -brute -d "$domain" > /dev/null
    amass subs -names -d "$domain" -o "discovery/${domain}_amass.txt"
    
    # Certificate transparency
    curl -s "https://crt.sh/?q=%.${domain}&output=json" | jq -r '.[].name_value' | sort -u > "discovery/${domain}_ct.txt"
    
    # DNS brute force
    dnsrecon -d "$domain" -D /usr/share/wordlists/dnsmap.txt -t brt > "discovery/${domain}_dnsrecon.txt"
    
    # Combine all sources
    cat discovery/${domain}_*.txt | sort -u > "discovery/${domain}_all_subdomains.txt"
    
done < discovery/domains.txt

# Consolidate all findings
cat discovery/*_all_subdomains.txt | sort -u > discovery/all_assets.txt
```

### Step 2: Technology Stack Analysis (1 hour)

```bash
# Comprehensive technology detection
echo "Analyzing technology stacks..."
httpx -l discovery/all_assets.txt -tech-detect -status-code -title -content-length -response-time > analysis/tech_stack.txt

# Identify technology patterns
echo "Technology summary:"
grep -o 'tech:\[[^]]*\]' analysis/tech_stack.txt | sort | uniq -c | sort -nr > analysis/tech_summary.txt

# Look for outdated or vulnerable technologies
grep -iE "(wordpress|drupal|joomla|php|apache|nginx|iis)" analysis/tech_stack.txt > analysis/cms_webservers.txt
```

### Step 3: Security Posture Assessment (2 hours)

```bash
# httpx wrote URLs (https://host:8443 [200] ...), but nmap -iL needs hostnames:
# keep the first field and strip the scheme, port, and path
cut -d' ' -f1 analysis/tech_stack.txt | sed -E 's#^[a-z]+://##; s#[:/].*$##' | sort -u > analysis/live_hostnames.txt

# Comprehensive port scanning
echo "Comprehensive port analysis..."
nmap -iL analysis/live_hostnames.txt -sS -sV -O --top-ports 1000 -T4 -oA analysis/comprehensive_scan

# Look for security misconfigurations
echo "Warning: Checking for security issues..."

# Check for exposed admin interfaces
grep -iE "(admin|login|dashboard|panel|cpanel|phpmyadmin)" analysis/tech_stack.txt > analysis/admin_interfaces.txt

# Check for development environments
grep -iE "(dev|test|staging|uat|demo)" discovery/all_assets.txt > analysis/dev_environments.txt

# Check for exposed databases
nmap -iL analysis/live_hostnames.txt -p 3306,5432,1433,27017,6379,9200,11211 -sV -T4 -oN analysis/database_exposure.txt

# Check for cloud storage
grep -E "(s3|blob|storage)" discovery/all_assets.txt > analysis/cloud_storage.txt
```

### Step 4: Risk Assessment and Reporting (1-2 hours)

```bash
# Generate comprehensive M&A security report
cat > reports/ma_security_assessment.md << EOF
# M&A Security Assessment: $TARGET_COMPANY

**Assessment Date:** $(date)  
**Assessed Domains:** $(cat discovery/domains.txt | tr '\n' ', ')  
**Total Assets Discovered:** $(wc -l < discovery/all_assets.txt)  
**Live Services:** $(wc -l < analysis/tech_stack.txt)

## Executive Summary

This assessment reveals the security posture of $TARGET_COMPANY's digital assets. Key findings include potential security risks that should be addressed post-acquisition.

## Asset Inventory

### Domain Portfolio
$(cat discovery/domains.txt | while read domain; do
    count=$(wc -l < "discovery/${domain}_all_subdomains.txt")
    echo "- $domain: $count subdomains"
done)

### Technology Stack Distribution
$(head -20 analysis/tech_summary.txt)

## Security Findings

### Critical Issues

#### Exposed Administrative Interfaces
$(cat analysis/admin_interfaces.txt | head -10)

#### Database Exposure
$(grep "open" analysis/database_exposure.txt)

#### Development Environment Exposure
$(cat analysis/dev_environments.txt | head -10)

### Medium Risk Issues

#### Outdated Technologies
$(grep -iE "(php/[4-7]|apache/[1-2]|nginx/1\.[0-9])" analysis/tech_stack.txt)

#### Cloud Storage Exposure
$(cat analysis/cloud_storage.txt)

## Risk Assessment

### High Priority Remediation
1. Secure or remove exposed administrative interfaces
2. Implement proper database access controls
3. Remove or secure development environments
4. Update outdated software components

### Medium Priority Actions
1. Implement Web Application Firewall (WAF)
2. Enable security headers
3. Conduct vulnerability assessments
4. Implement monitoring and logging

## Financial Impact Considerations

### Immediate Costs
- Emergency security remediation: \$50,000 - \$200,000
- Security tool implementation: \$25,000 - \$100,000
- Compliance gap remediation: \$100,000 - \$500,000

### Ongoing Costs
- Additional security staff: \$150,000 - \$300,000/year
- Security tool licensing: \$50,000 - \$150,000/year
- Compliance maintenance: \$75,000 - \$200,000/year

## Recommendations

### Pre-Acquisition
1. Require immediate remediation of critical issues
2. Negotiate security remediation costs
3. Include security warranties in acquisition agreement

### Post-Acquisition (First 90 days)
1. Implement emergency security controls
2. Conduct comprehensive vulnerability assessment
3. Integrate into corporate security program
4. Establish ongoing monitoring

### Long-term Integration
1. Align with corporate security standards
2. Implement unified security architecture
3. Establish security governance
4. Regular security assessments

## Appendices

### A. Complete Asset Inventory
[See discovery/all_assets.txt]

### B. Technical Findings
[See analysis/ directory]

### C. Evidence
[See evidence/ directory]
EOF

echo "M&A assessment completed: reports/ma_security_assessment.md"
```

---

## Bug Bounty Reconnaissance

**Scenario:** You're participating in a bug bounty program and need to efficiently map the target's attack surface.

**Difficulty:** Intermediate  
**Time Required:** 1-2 hours  
**Prerequisites:** Bug bounty program scope, intermediate skills  
**Output:** Comprehensive target reconnaissance

### Step 1: Scope Analysis and Planning (15 minutes)

```bash
# Set up bug bounty reconnaissance
PROGRAM="example-corp"
SCOPE_DOMAINS="*.example.com,api.example.com,mobile.example.com"
BB_DIR="bugbounty_${PROGRAM}_$(date +%Y%m%d_%H%M%S)"

mkdir -p "$BB_DIR"/{recon,analysis,targets,notes}
cd "$BB_DIR"

# Document scope
cat > notes/scope.md << EOF
# Bug Bounty Scope: $PROGRAM

## In Scope
$SCOPE_DOMAINS

## Out of Scope
- Third-party services
- Social engineering
- Physical attacks
- DoS attacks

## Program Rules
- Report duplicates are not rewarded
- Test accounts: test@example.com / password123
- Rate limiting: Max 10 requests/second
EOF

# Create target list
echo "$SCOPE_DOMAINS" | tr ',' '\n' | sed 's/\*\.//g' > recon/root_domains.txt
```

### Step 2: Aggressive Subdomain Discovery (30 minutes)

```bash
# Multi-source subdomain enumeration
while IFS= read -r domain; do
    echo "Enumerating: $domain"
    
    # Passive sources
    subfinder -d "$domain" -all -silent > "recon/${domain}_subfinder.txt"
    amass enum -d "$domain" > /dev/null
    amass subs -names -d "$domain" -o "recon/${domain}_amass.txt"
    
    # Certificate transparency
    curl -s "https://crt.sh/?q=%.${domain}&output=json" | jq -r '.[].name_value' | sort -u > "recon/${domain}_ct.txt"
    
    # GitHub dorking for subdomains
    curl -s "https://api.github.com/search/code?q=${domain}+extension:txt" | jq -r '.items[].html_url' > "recon/${domain}_github.txt"
    
    # Combine all sources
    cat recon/${domain}_*.txt | sort -u > "recon/${domain}_all_subs.txt"
    
done < recon/root_domains.txt

# Consolidate all subdomains
cat recon/*_all_subs.txt | sort -u > recon/all_subdomains.txt
echo "Found $(wc -l < recon/all_subdomains.txt) total subdomains"
```

### Step 3: Live Target Identification (20 minutes)

```bash
# Identify live targets with detailed information
echo "Identifying live targets..."
httpx -l recon/all_subdomains.txt -tech-detect -status-code -title -content-length -response-time -follow-redirects > analysis/live_targets.txt

# Filter for interesting targets
echo "Filtering interesting targets..."

# Web applications (potential for XSS, SQLi, etc.)
grep -E "(200|403)" analysis/live_targets.txt | grep -v "404\|301\|302" > targets/web_apps.txt

# API endpoints
grep -iE "(api|rest|graphql|json)" analysis/live_targets.txt > targets/api_endpoints.txt

# Admin/login interfaces
grep -iE "(admin|login|dashboard|panel|auth)" analysis/live_targets.txt > targets/admin_interfaces.txt

# Development environments
grep -iE "(dev|test|staging|uat|beta)" analysis/live_targets.txt > targets/dev_environments.txt
```

### Step 4: Technology Profiling (15 minutes)

```bash
# Analyze technology stacks for known vulnerabilities
echo "Profiling technologies..."

# Extract technology information
grep -o 'tech:\[[^]]*\]' analysis/live_targets.txt | sort | uniq -c | sort -nr > analysis/tech_profile.txt

# Look for potentially vulnerable technologies
grep -iE "(wordpress|drupal|joomla|struts|spring|laravel)" analysis/live_targets.txt > targets/cms_frameworks.txt

# Check for interesting headers and technologies
httpx -l <(cut -d' ' -f1 targets/web_apps.txt) -include-response-header -tech-detect > analysis/detailed_headers.txt
```

### Step 5: Target Prioritization (20 minutes)

```bash
# Create prioritized target list
cat > targets/priority_targets.md << EOF
# Bug Bounty Target Prioritization

## High Priority Targets

### Admin Interfaces
$(cat targets/admin_interfaces.txt | head -10)

### API Endpoints
$(cat targets/api_endpoints.txt | head -10)

### Development Environments
$(cat targets/dev_environments.txt | head -5)

## Medium Priority Targets

### CMS/Framework Applications
$(cat targets/cms_frameworks.txt | head -10)

### Standard Web Applications
$(cat targets/web_apps.txt | head -15)

## Attack Vectors to Test

### High-Value Targets
1. **Admin panels**: Test for default credentials, brute force protection
2. **API endpoints**: Test for authentication bypass, injection flaws
3. **Dev environments**: Often have weaker security controls

### Common Vulnerabilities
1. **XSS**: Test input fields, URL parameters
2. **SQL Injection**: Test database interactions
3. **Authentication bypass**: Test login mechanisms
4. **IDOR**: Test object references
5. **SSRF**: Test URL parameters and file uploads

## Testing Notes
- Use Burp Suite for manual testing
- Set up automated scanning with nuclei
- Document all findings with PoC
- Respect rate limits and scope
EOF

echo "Target prioritization completed: targets/priority_targets.md"
```

---

## Cloud Migration Assessment

**Scenario:** Your organization is migrating to the cloud and needs to assess the security implications of the current and future attack surface.

**Difficulty:** Advanced  
**Time Required:** 3-6 hours  
**Prerequisites:** The AWS CLI configured with read-only credentials for the target account (the `SecurityAudit` or `ReadOnlyAccess` managed policy is enough), plus `jq` and [cdncheck](../tools/modern_tools.md#cdncheck)  
**Output:** An inventory of the cloud estate, the exposure it creates, and the DNS that no longer matches it

> These steps are for AWS. Every command was run end to end before publishing against
> [LocalStack](https://github.com/localstack/localstack) 4.0 (community edition), an AWS
> emulator, seeded with a post-migration account: instances in two regions, a security
> group open to SSH, a public bucket, and DNS pointing at a deleted bucket and at an IP the
> account no longer holds. The workflow found each of those. An emulator can't prove
> everything — real IAM permission boundaries and AWS Organizations (multi-account) setups
> weren't tested — so check results against the AWS console the first time you run it.

### Step 1: Set Up and Confirm Scope (15 minutes)

```bash
# Only assess accounts and domains you own or are explicitly authorized to test
MIGRATION_PROJECT="CloudMigration2025"
CURRENT_DOMAINS="legacy.example.com,portal.example.com,api.example.com"   # names being migrated

MIGRATION_DIR="cloud_migration_assessment_$(date +%Y%m%d)"
mkdir -p "$MIGRATION_DIR"/{current,cloud,analysis,reports}
cd "$MIGRATION_DIR" || exit 1

# Confirm which AWS account these credentials reach -- it must be the one in scope
aws sts get-caller-identity --query '[Account,Arn]' --output text | tee cloud/account.txt

# Document migration scope
cat > migration_scope.md << EOF
# Cloud Migration Security Assessment

**Project:** $MIGRATION_PROJECT  
**Assessment Date:** $(date)

## Current Environment
$CURRENT_DOMAINS

## Target Cloud Environment
AWS account $(cut -f1 cloud/account.txt)

## Migration Timeline
- Phase 1: Web applications (Month 1-2)
- Phase 2: APIs and services (Month 3-4)
- Phase 3: Databases and storage (Month 5-6)
EOF
```

### Step 2: Inventory Compute in Every Region (45 minutes)

Migrations scatter resources: test instances get launched in whichever region was
convenient and forgotten there. Inventory every region, not just the main one.

```bash
REGIONS=$(aws ec2 describe-regions --query 'Regions[].RegionName' --output text)

# Instances: region, ID, public IP, private IP, state, Name tag
for region in $REGIONS; do
  aws ec2 describe-instances --region "$region" \
    --query 'Reservations[].Instances[].[InstanceId,PublicIpAddress,PrivateIpAddress,State.Name,Tags[?Key==`Name`]|[0].Value]' \
    --output text | sed "s/^/$region\t/"
done > cloud/ec2_instances.tsv

# Elastic IPs, including any allocated but not attached
for region in $REGIONS; do
  aws ec2 describe-addresses --region "$region" --query 'Addresses[].PublicIp' --output text | tr '\t' '\n'
done | sed '/^$/d' > cloud/elastic_ips.txt

# Every public IP the account holds right now
{ awk -F'\t' '$3 != "None" {print $3}' cloud/ec2_instances.tsv; cat cloud/elastic_ips.txt; } \
  | sort -u > cloud/public_ips.txt

cut -f1 cloud/ec2_instances.tsv | sort | uniq -c   # instances per region
```

### Step 3: Inventory Storage and DNS (30 minutes)

```bash
aws s3api list-buckets --query 'Buckets[].Name' --output text | tr '\t' '\n' | sort > cloud/s3_buckets.txt

# A and CNAME records in every hosted zone: name, type, value
for zone in $(aws route53 list-hosted-zones --query 'HostedZones[].Id' --output text); do
  aws route53 list-resource-record-sets --hosted-zone-id "$zone" \
    --query "ResourceRecordSets[?Type=='A' || Type=='CNAME'].[Name,Type,ResourceRecords[0].Value]" \
    --output text
done | sed 's/\.\t/\t/' > cloud/dns_records.tsv
```

### Step 4: Find What the Cloud Exposes (45 minutes)

```bash
# Security group rules that accept traffic from anywhere: region, group, name, ports
for region in $REGIONS; do
  aws ec2 describe-security-groups --region "$region" --output json | jq -r --arg r "$region" '
    .SecurityGroups[] | . as $g | .IpPermissions[]
    | select(any(.IpRanges[]?; .CidrIp == "0.0.0.0/0"))
    | [$r, $g.GroupId, $g.GroupName, (.FromPort // "all"), (.ToPort // "all")] | @tsv'
done > analysis/open_security_groups.tsv

# Buckets whose policy allows everyone ("*")
while read -r bucket; do
  aws s3api get-bucket-policy --bucket "$bucket" --query Policy --output text 2>/dev/null \
    | jq -e '.Statement[] | select(.Effect == "Allow" and (.Principal == "*" or .Principal.AWS == "*"))' \
      > /dev/null 2>&1 && echo "$bucket"
done < cloud/s3_buckets.txt > analysis/public_policy_buckets.txt

# Buckets where any public-access-block setting is off (or none is configured).
# New buckets block public access by default; someone turned this off.
while read -r bucket; do
  settings=$(aws s3api get-public-access-block --bucket "$bucket" --output text \
    --query 'PublicAccessBlockConfiguration.[BlockPublicAcls,IgnorePublicAcls,BlockPublicPolicy,RestrictPublicBuckets]' 2>/dev/null) \
    && ! grep -q False <<< "$settings" || echo "$bucket"
done < cloud/s3_buckets.txt > analysis/buckets_not_blocking_public_access.txt

cat analysis/open_security_groups.tsv analysis/public_policy_buckets.txt
```

The policy check looks for an `Allow` to everyone; it doesn't evaluate conditions. On AWS,
`aws s3api get-bucket-policy-status` gives AWS's own verdict on whether a bucket is public
and is worth running too — it isn't implemented in the emulator this was tested on.

### Step 5: Reconcile DNS With What the Account Holds (45 minutes)

This is where migrations leave risk behind: DNS keeps pointing at things that moved or
were deleted.

```bash
# A records pointing at IPs this account doesn't hold
awk -F'\t' '$2 == "A" {print $1 "\t" $3}' cloud/dns_records.tsv \
  | while IFS=$'\t' read -r name ip; do
      grep -qxF "$ip" cloud/public_ips.txt || printf '%s\t%s\n' "$name" "$ip"
    done > analysis/a_records_outside_account.tsv

# Which of those IPs belong to a cloud provider? A released cloud IP can be
# re-allocated to someone else, who then receives your traffic.
cut -f2 analysis/a_records_outside_account.tsv | cdncheck -resp -silent > analysis/outside_ips_by_provider.txt

# CNAMEs to S3 website endpoints whose bucket no longer exists: a takeover risk
awk -F'\t' '$2 == "CNAME" && $3 ~ /\.s3-website[.-]/ {print $1 "\t" $3}' cloud/dns_records.tsv \
  | while IFS=$'\t' read -r name target; do
      grep -qxF "${target%%.s3-website*}" cloud/s3_buckets.txt || printf '%s\t%s\n' "$name" "$target"
    done > analysis/dangling_s3_cnames.tsv

# Legacy names with no record in the cloud zones yet (not migrated, or forgotten)
tr ',' '\n' <<< "$CURRENT_DOMAINS" | sort -u > current/legacy_names.txt
cut -f1 cloud/dns_records.tsv | sort -u > cloud/dns_names.txt
comm -23 current/legacy_names.txt cloud/dns_names.txt > analysis/not_in_cloud_dns.txt
```

Triage `a_records_outside_account.tsv` by provider: an IP in your on-premises ranges is a
system that hasn't migrated yet; one that `cdncheck` places in a cloud provider's range is
most likely a released address and should be removed or reclaimed now. Run the
[Subdomain Takeover Sweep](#subdomain-takeover-sweep) against the names in
`dangling_s3_cnames.tsv` before you delete them, to confirm the exposure.

### Step 6: Report (30 minutes)

```bash
cat > reports/migration_assessment.md << EOF
# Cloud Migration Assessment: $MIGRATION_PROJECT

**Account:** $(cut -f1 cloud/account.txt)  
**Date:** $(date)

## Inventory
- Instances: $(wc -l < cloud/ec2_instances.tsv) across $(cut -f1 cloud/ec2_instances.tsv | sort -u | wc -l) region(s)
- Public IPs held: $(wc -l < cloud/public_ips.txt)
- Buckets: $(wc -l < cloud/s3_buckets.txt)
- DNS records (A/CNAME): $(wc -l < cloud/dns_records.tsv)

## Exposure
- Security group rules open to the internet: $(wc -l < analysis/open_security_groups.tsv)
- Buckets with a policy allowing everyone: $(wc -l < analysis/public_policy_buckets.txt)
- Buckets with public access blocking turned off: $(wc -l < analysis/buckets_not_blocking_public_access.txt)

## DNS That No Longer Matches the Account
- A records pointing outside the account: $(wc -l < analysis/a_records_outside_account.tsv)
- CNAMEs to deleted buckets (takeover risk): $(wc -l < analysis/dangling_s3_cnames.tsv)
- Legacy names not yet in cloud DNS: $(wc -l < analysis/not_in_cloud_dns.txt)
EOF
cat reports/migration_assessment.md
```

Re-run Steps 2–6 after each migration wave: the comparison is most useful as the estate
changes, not just once at the end.

---

## Subdomain Takeover Sweep

**Scenario:** A subdomain's DNS still points at a third-party service — a GitHub Pages site, a cloud bucket, a SaaS app — that nobody holds any more. Whoever claims it next can serve content on your domain. You want to find those records first.

**Difficulty:** Intermediate  
**Time Required:** 45 minutes  
**Prerequisites:** alterx, puredns (with massdns), dnsx, and subzy installed — see the [Modern ASM Toolchain](../tools/modern_tools.md); a list of your known subdomains  
**Output:** Takeover-prone subdomains with their DNS targets, a findings record, and alerts for new cases on later runs

> Every command here was run end to end before publishing, against a test zone containing
> one dangling CNAME and one healthy one: the sweep flagged only the dangling record,
> alerted once, stayed quiet on repeat runs, and came back clean after the record was removed.

### Step 1: Set Up and Confirm Scope (5 minutes)

```bash
# Only sweep domains you own or are explicitly authorized to test
DOMAIN="example.com"
KNOWN="/path/to/known-subdomains.txt"   # one per line: your asset inventory, or the
                                        # subdomain list from New Domain Assessment
RESOLVERS="/path/to/resolvers.txt"      # a large list of public resolvers
TRUSTED="/path/to/trusted.txt"          # a few resolvers you trust, for validation
BASE="$HOME/takeover-sweeps"            # keeps state between runs (see Step 7)

WORKDIR="$BASE/takeover_sweep_${DOMAIN}_$(date +%Y%m%d_%H%M%S)"
mkdir -p "$WORKDIR" && cd "$WORKDIR" || exit 1
cp "$KNOWN" known.txt
echo "$(wc -l < known.txt) known subdomains"
```

### Step 2: Expand with Likely Names (5 minutes)

Dangling records often sit on names nobody remembers. Permutations of the names you know
(`dev-api`, `api-staging`, …) catch some of them.

```bash
# < /dev/null: alterx also reads stdin, and would wait forever in cron or CI
alterx -l known.txt -silent < /dev/null > permutations.txt

sort -u known.txt permutations.txt > candidates.txt
echo "$(wc -l < candidates.txt) candidates"
```

### Step 3: Resolve, Filtering Out Wildcards (10 minutes)

```bash
puredns resolve candidates.txt -r "$RESOLVERS" --resolvers-trusted "$TRUSTED" \
  -w resolved.txt --write-wildcards wildcards.txt -q < /dev/null > /dev/null
echo "$(wc -l < resolved.txt) names resolve"
```

> **Don't swap in an A-record-only resolve here.** A plain `dnsx` lookup drops names whose
> CNAME target no longer exists — and those are exactly the dangling records this sweep
> is hunting. puredns keeps them.

### Step 4: Find CNAMEs (5 minutes)

A takeover needs an alias pointing somewhere else, so only CNAMEs go forward.

```bash
# Each alias and where it points
dnsx -l resolved.txt -silent -cname -resp -nc -r "$RESOLVERS" > cnames.txt
cat cnames.txt
#   blog.example.com [CNAME] [example-org.github.io]

# Just the hostnames, for the next step
dnsx -l resolved.txt -silent -cname -r "$RESOLVERS" > cname-hosts.txt
```

### Step 5: Check for Takeover Fingerprints (10 minutes)

subzy requests each alias and matches the response against known "this service isn't
claimed" pages.

```bash
subzy run --targets cname-hosts.txt --hide_fails < /dev/null \
  | sed 's/\x1b\[[0-9;]*m//g' \
  | awk '/^\[ VULNERABLE \]/ {print $5}' > flagged.txt
echo "$(wc -l < flagged.txt) flagged"
cat flagged.txt
```

> **Parse the terminal output, not `--output`.** subzy's JSON file is unreliable: the same
> run wrote `null` in 3 of 5 attempts while printing the finding on screen every time.
> The `sed` strips the color codes subzy emits even into a pipe.

### Step 6: Confirm and Remediate (10 minutes)

A fingerprint match is a lead, not proof. Check where each flagged name points, then fix it.

```bash
grep -Ff flagged.txt cnames.txt

# Keep a record of what was found
{ echo "Takeover sweep: $DOMAIN ($(date))"; echo; grep -Ff flagged.txt cnames.txt; } > findings.md
```

For each confirmed finding:

- **No longer needed?** Delete the DNS record. This is the usual fix.
- **Still needed?** Recreate the resource in an account you control (the Pages site, the
  bucket, the app), then re-run this step to confirm it's no longer flagged.
- **Never claim a resource** for a domain you aren't authorized to test. For third parties,
  report it through [responsible disclosure](../resources/security_considerations.md#3-responsible-disclosure).

### Step 7: Re-run on a Schedule and Alert on New Findings (5 minutes)

Takeover risk appears whenever someone deletes a cloud resource and forgets the DNS, so
run the sweep regularly and alert only on what's new.

```bash
touch "$BASE/flagged-previous.txt"
comm -13 <(sort "$BASE/flagged-previous.txt") <(sort flagged.txt) > new-findings.txt
if [ -s new-findings.txt ]; then
  echo "NEW takeover candidates:"
  cat new-findings.txt
fi
cp flagged.txt "$BASE/flagged-previous.txt"
```

Save Steps 1–7 as a script and schedule it, for example weekly:

```bash
# crontab -e
30 3 * * 1 /path/to/takeover_sweep.sh
```

Pipe `new-findings.txt` into your alerting (see [Change Tracking](change_tracking.md#integration-with-alerting))
so a new candidate reaches someone the same day.
