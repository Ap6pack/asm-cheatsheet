# Security and Legal Considerations for ASM

This document outlines critical security, legal, and ethical considerations when conducting Attack Surface Management activities.

## Legal and Ethical Framework

### 1. Authorization Requirements

**CRITICAL: Only scan assets you own or have explicit written permission to test.**

#### What Constitutes Authorization?
- **Written permission** from asset owner or authorized representative
- **Bug bounty program** with clearly defined scope
- **Penetration testing contract** with specific scope definition
- **Your own infrastructure** that you control

#### What is NOT Authorization?
- Verbal permission without documentation
- Assumed permission based on public accessibility
- Educational or research purposes without explicit consent
- "Testing" competitor systems

### 2. Legal Boundaries by Jurisdiction

This is an outline, not legal advice. Laws change and courts read them differently; take
advice from a lawyer who knows the jurisdictions involved before work that isn't clearly
authorised.

#### United States
- **Computer Fraud and Abuse Act (18 U.S.C. § 1030)** prohibits accessing a computer
  without authorization or exceeding authorized access. *Van Buren v. United States*
  (2021) narrowed "exceeds authorized access", but testing systems you have no permission
  to test still carries risk.
- **The Justice Department's 2022 charging policy** says good-faith security research
  should not be prosecuted under the CFAA. It's a prosecution policy, not a legal
  protection: it doesn't bind state prosecutors or prevent civil lawsuits.
- **State computer crime laws** apply as well, and some are broader than the CFAA.

#### United Kingdom
- **Computer Misuse Act 1990** makes unauthorised access an offence, with no defence for
  security research. Reform to add one has been discussed for years; check the current
  position before relying on it.

#### European Union
- **Directive 2013/40/EU** requires member states to criminalise illegal access and system
  interference. National laws implement it and differ in detail. Some countries, such as
  Belgium, now protect good-faith researchers who follow set conditions.
- **GDPR** applies when reconnaissance collects personal data: names and email addresses
  in certificates, WHOIS records or code repositories.
- **NIS2** requires essential and important entities to handle vulnerabilities and
  establishes coordinated vulnerability disclosure through national CSIRTs.
- **The Cyber Resilience Act** requires manufacturers of products with digital elements to
  report actively exploited vulnerabilities, from 11 September 2026.

#### Across Borders
- **Scanning a host abroad** can bring the laws of your country, the target's country and
  the hosting provider's country into play.
- **Data protection and data residency laws** affect where you can store results.
- **Export controls** (the Wassenaar Arrangement and national rules) can cover some
  intrusion tools and techniques.

### 3. Responsible Disclosure

#### Timeline Framework
There's no single industry standard. These are the defaults that well-known coordinators
use; agree a timeline with the owner and extend it when they're working on a fix in good
faith.

```
Day 0    Report through the owner's published channel: security.txt (RFC 9116),
         bug bounty platform or vulnerability disclosure policy
Day 7    No acknowledgement? Try another contact, or ask a national CERT/CSIRT to help
Day 45   CERT/CC's default publication deadline
Day 90   Google Project Zero's default deadline (plus 30 days if a fix ships in time)
```

#### Disclosure Process
1. **Initial Contact**
   - Use the contact in `/.well-known/security.txt` if there is one
   - Check for bug bounty program
   - Provide clear, professional communication

2. **Information to Include**
   - Clear vulnerability description
   - Steps to reproduce
   - Potential impact assessment
   - Suggested remediation
   - Your contact information

3. **Documentation**
   - Keep records of all communications
   - Screenshot evidence with timestamps
   - Maintain chain of custody for findings

## Technical Security Considerations

### 1. Rate Limiting and Respectful Scanning

#### General Principles
- **Respect target resources** - Don't overwhelm systems
- **Use reasonable delays** between requests
- **Monitor for blocking** and adjust accordingly
- **Implement exponential backoff** for retries

#### Tool-Specific Rate Limits

**Shodan API:**
```bash
# Free account: 100 queries/month
# Academic: 10,000 queries/month  
# Small business: 10,000 queries/month
# Corporate: 1,000,000 queries/month

# Check your usage
shodan info

# Implement delays in scripts
for query in "${queries[@]}"; do
    shodan search "$query"
    sleep 5  # 5-second delay between queries
done
```

**GitHub API:**
```bash
# Unauthenticated: 60 requests/hour
# Authenticated: 5,000 requests/hour
# GitHub Apps: 15,000 requests/hour

# Check rate limit status
curl -H "Authorization: token YOUR_TOKEN" \
     https://api.github.com/rate_limit

# Implement rate limiting
check_rate_limit() {
    remaining=$(curl -s -H "Authorization: token $GITHUB_TOKEN" \
                https://api.github.com/rate_limit | \
                jq '.rate.remaining')
    
    if [ "$remaining" -lt 10 ]; then
        echo "Rate limit low, sleeping..."
        sleep 3600  # Wait 1 hour
    fi
}
```

**VirusTotal API:**
```bash
# Public API: 4 requests/minute
# Private API: 1000 requests/minute

# Rate-limited scanning
scan_with_vt() {
    local url="$1"
    curl -X POST 'https://www.virustotal.com/vtapi/v2/url/scan' \
         -d "apikey=$VT_API_KEY&url=$url"
    sleep 15  # Ensure we don't exceed 4/minute
}
```

**Certificate Transparency:**
```bash
# crt.sh: No official rate limit, but be respectful
# Facebook CT: 100 requests/hour

# Implement delays for CT queries
query_ct_logs() {
    local domain="$1"
    curl -s "https://crt.sh/?q=%.${domain}&output=json"
    sleep 2  # 2-second delay between queries
}
```

### 2. Make Your Traffic Identifiable

Authorised scanning has nothing to hide. Making your traffic easy to recognise means a
defender who notices it can check it against the engagement instead of escalating it.

- **Scan from fixed IP addresses** and give them to the owner before you start.
- **Send a User-Agent that names you and gives a contact**, for example
  `ExampleCorp-ASM/1.0 (+mailto:security@example.com)`.
- **Set reverse DNS on your scanners**, and serve a short page on port 80 that explains
  the scanning and how to opt out. Internet-wide scanners such as Shodan and Censys do this.

Rotating proxies, Tor and randomised User-Agents do the opposite. They make authorised
work look like an attack, and they're often banned by bug bounty rules.

### 3. Data Protection and Privacy

#### Sensitive Data Handling
```bash
# Secure temporary files
TEMP_DIR=$(mktemp -d)
trap "rm -rf $TEMP_DIR" EXIT

# Encrypt sensitive findings
encrypt_findings() {
    local file="$1"
    gpg --cipher-algo AES256 --compress-algo 1 \
        --symmetric --output "${file}.gpg" "$file"
    shred -vfz -n 3 "$file"  # Secure deletion
}

# Anonymize IP addresses in logs
anonymize_ips() {
    sed -E 's/([0-9]{1,3}\.){3}[0-9]{1,3}/XXX.XXX.XXX.XXX/g' "$1"
}
```

#### GDPR Compliance for ASM
```bash
# Data minimization - only collect necessary data
collect_minimal_data() {
    # Only collect technical indicators, not personal data
    nmap -sS --top-ports 100 "$target" | \
    grep -E "(open|filtered)" | \
    awk '{print $1,$3}' > technical_findings.txt
}

# Data retention policy
cleanup_old_data() {
    # Remove data older than 90 days
    find ./asm_data -type f -mtime +90 -delete
}
```

## Operational Security (OpSec)

### 1. Infrastructure Isolation

#### Dedicated ASM Environment
```bash
# Use isolated VM or container
docker run -it --rm \
    -v $(pwd)/results:/results \
    kalilinux/kali-rolling

# Network isolation
# Use separate network segment for ASM activities
# Implement egress filtering
```

#### Tool Isolation
```bash
# Use virtual environments for Python tools
python3 -m venv asm_env
source asm_env/bin/activate
pip install -r requirements.txt

# Containerized tools
docker run --rm -v $(pwd):/data \
    projectdiscovery/subfinder -d example.com
```

### 2. Logging and Monitoring

#### Secure Logging
```bash
# Centralized logging with encryption
log_activity() {
    local activity="$1"
    local timestamp=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
    echo "$timestamp - $activity" | \
    gpg --encrypt -r security@company.com >> secure.log.gpg
}

# Audit trail
maintain_audit_trail() {
    cat > audit_entry.json << EOF
{
    "timestamp": "$(date -u +"%Y-%m-%dT%H:%M:%SZ")",
    "operator": "$USER",
    "target": "$TARGET",
    "tool": "$TOOL",
    "command": "$COMMAND",
    "authorization": "$AUTH_REFERENCE"
}
EOF
}
```

## Compliance Frameworks

### 1. ISO 27001 Alignment

#### Risk Assessment
```bash
# Document risk assessment for ASM activities
create_risk_assessment() {
    cat > risk_assessment.md << EOF
# ASM Risk Assessment

## Scope
- Target: $TARGET
- Authorization: $AUTHORIZATION
- Timeline: $START_DATE to $END_DATE

## Risks Identified
1. Service disruption due to scanning
2. Legal issues from unauthorized access
3. Data exposure during collection

## Mitigation Measures
1. Rate limiting and respectful scanning
2. Proper authorization documentation
3. Encrypted data storage and transmission

## Approval
- Security Officer: [Signature]
- Legal Review: [Signature]
- Date: $(date)
EOF
}
```

### 2. NIST Cybersecurity Framework 2.0

| Function | What ASM contributes |
|---|---|
| Govern (GV) | Scope, asset ownership, and the organisation's tolerance for external exposure |
| Identify (ID) | The external asset inventory (ID.AM), from discovery and cloud APIs |
| Protect (PR) | Removing or restricting exposed services; certificate and configuration hygiene |
| Detect (DE) | Alerts on new assets and changes to existing ones |
| Respond (RS) | Triage and remediation of findings, and handling of incoming reports |
| Recover (RC) | Confirming fixes, and feeding lessons back into scope and monitoring |

## Tool-Specific Security Configurations

### 1. Nmap Settings for Low-Impact Scans

```bash
# Moderate timing, a hard rate cap, few retries, and a limit per host
nmap_low_impact() {
    local target="$1"
    nmap -sS -T3 --max-rate 100 --max-retries 2 --host-timeout 30m \
         --top-ports 1000 -oA "scan_${target//\//_}" "$target"
}
```

Nmap's evasion options (`-f`, `--data-length`, `--spoof-mac`, `--source-port`, decoys)
exist for testing whether your own firewalls and IDS catch them. They have no place in
routine ASM, and on someone else's network they suggest an attack in progress.

### 2. Subdomain Enumeration Security

```bash
# Low-impact subdomain enumeration
safe_subdomain_enum() {
    local domain="$1"

    # Passive sources only: nothing is sent to the target's own servers.
    # Amass v5 is passive by default; leave out -active and -brute.
    amass enum -d "$domain" -timeout 30 > /dev/null
    amass subs -names -d "$domain" -o "${domain}_amass.txt"

    # subfinder: cap requests per second to third-party sources
    subfinder -d "$domain" -all -silent -rl 10 -o "${domain}_subfinder.txt"
}
```

API keys for Amass belong in `~/.config/amass/datasources.yaml` (mode `0600`),
not on the command line, where they show up in shell history and process
listings.

### 3. API Security Best Practices

```bash
# Secure API key management
setup_api_keys() {
    # Store in encrypted file
    gpg --symmetric --cipher-algo AES256 api_keys.txt
    
    # Load keys securely
    load_api_keys() {
        eval $(gpg --decrypt api_keys.txt.gpg | grep -E '^export')
    }
    
    # Rotate keys regularly
    rotate_api_keys() {
        echo "Rotating API keys on $(date)" >> key_rotation.log
        # Implementation specific to each service
    }
}
```

## Legal Resources and References

### 1. Legal Consultation

#### When to Consult Legal Counsel
- Cross-border scanning activities
- Government or critical infrastructure targets
- Unclear authorization scope
- Potential legal gray areas

#### Documentation Requirements
- Written authorization letters
- Scope definition documents
- Data handling agreements
- Incident response procedures

### 2. Professional Organizations

#### Security Communities
- **OWASP** - Open Worldwide Application Security Project
- **SANS Institute** - Training, research and the Internet Storm Center
- **ISC2** - Certification body (formerly (ISC)²)
- **ISSA** - Information Systems Security Association

#### Legal Resources
- **EFF** - Electronic Frontier Foundation, including its Coders' Rights Project
- **disclose.io** - Safe harbor language for vulnerability disclosure programs
- **Local bar associations** - Cybersecurity law specialists

## Best Practices Summary

### 1. Pre-Engagement Checklist
- [ ] Written authorization obtained
- [ ] Scope clearly defined
- [ ] Legal review completed
- [ ] Technical safeguards implemented
- [ ] Incident response plan ready

### 2. During Engagement
- [ ] Respect rate limits
- [ ] Monitor for blocking/detection
- [ ] Document all activities
- [ ] Secure data handling
- [ ] Regular authorization verification

### 3. Post-Engagement
- [ ] Secure data storage
- [ ] Responsible disclosure
- [ ] Documentation retention
- [ ] Lessons learned capture
- [ ] Tool and process improvement

## Emergency Procedures

### 1. If You Discover Critical Vulnerabilities

```bash
# Immediate response procedure
critical_vuln_response() {
    local vuln_details="$1"
    
    # 1. Stop further testing
    echo "CRITICAL VULNERABILITY DISCOVERED - STOPPING SCAN" | \
    tee -a emergency.log
    
    # 2. Secure evidence
    encrypt_findings "critical_vuln_$(date +%Y%m%d_%H%M%S).txt"
    
    # 3. Immediate notification
    send_emergency_notification "$vuln_details"
    
    # 4. Document timeline
    echo "$(date): Critical vulnerability discovered" >> timeline.log
}
```

### 2. If You Receive Legal Contact

```bash
# Legal contact response
legal_contact_response() {
    # 1. Stop all activities immediately
    pkill -f "nmap|amass|subfinder|httpx"
    
    # 2. Preserve evidence
    tar -czf evidence_$(date +%Y%m%d).tar.gz logs/ results/
    
    # 3. Contact legal counsel
    echo "Legal contact received at $(date)" >> legal_log.txt
    
    # 4. Prepare documentation
    generate_activity_report
}
```

Remember: When in doubt, err on the side of caution and seek legal counsel before proceeding with any ASM activities.
