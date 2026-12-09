# ASM Automation Scripts

This directory contains practical automation scripts for Attack Surface Management tasks. These scripts are designed to work with the workflows and methodologies described in our comprehensive ASM guides.

## 🔗 Related Resources

- **[Getting Started Guide](../getting-started.md)** - Learn the basics before using these scripts
- **[Practical Workflows](../examples/practical_workflows.md)** - See these scripts in action
- **[Security Considerations](../resources/security_considerations.md)** - Important legal and ethical guidelines
- **[Learning Guide](../resources/learning_guide.md)** - Structured learning path for ASM automation

## Available Scripts

### 🔍 basic_asm_scan.sh
**Purpose:** Complete ASM workflow automation  
**Download:** [basic_asm_scan.sh](/scripts/basic_asm_scan.sh)  
**Usage:** `./basic_asm_scan.sh domain.com`

**What it does:**
1. Discovers subdomains using Amass (passive)
2. Finds live web services with httpx
3. Performs basic port scanning with nmap
4. Takes screenshots with gowitness
5. Organizes results in timestamped directory

**Requirements:**
- amass
- httpx
- nmap
- gowitness

**Example:**
```bash
chmod +x basic_asm_scan.sh
./basic_asm_scan.sh example.com
```

### 📊 monitor_changes.py
**Purpose:** Website change detection and monitoring  
**Download:** [monitor_changes.py](/scripts/monitor_changes.py)  
**Usage:** `python3 monitor_changes.py urls.txt`

**What it does:**
1. Monitors websites for content changes
2. Maintains baseline hashes
3. Detects and reports differences
4. Tracks content length changes

**Requirements:**
- Python 3.x
- requests library (`pip install requests`)

**Setup:**
```bash
# Create URLs file
echo "https://example.com" > urls.txt
echo "https://api.example.com/status" >> urls.txt

# Run monitoring
python3 monitor_changes.py urls.txt

# Schedule with cron for continuous monitoring
# Add to crontab: 0 */6 * * * /path/to/monitor_changes.py /path/to/urls.txt
```

### 🚨 incident_response.sh
**Purpose:** Rapid discovery of a domain's exposed services during an incident  
**Download:** [incident_response.sh](/scripts/incident_response.sh)  
**Usage:** `./incident_response.sh example.com [incident-id]`

**What it does:**
1. Finds subdomains (subfinder, crt.sh, and Amass when installed)
2. Flags web services that look like admin panels, logins or APIs
3. Port scans for exposed databases and remote access, and lists high-risk hosts
4. Checks for readable `.git`, `.env`, AWS credential and SQL backup files
5. Takes screenshots (GoWitness, when installed) and writes an incident summary

**Requirements:**
- subfinder, httpx, dnsx, nmap
- jq, curl
- amass and gowitness (optional)

See the [Incident Response scenario](/scenarios/incident-response) for step-by-step use.

### 💼 ma_due_diligence.sh
**Purpose:** External security assessment of an acquisition target  
**Download:** [ma_due_diligence.sh](/scripts/ma_due_diligence.sh)  
**Usage:** `./ma_due_diligence.sh "Company" domains.txt`

**What it does:**
1. Inventories subdomains from passive sources across all of the target's domains
2. Profiles each web service's technology and flags end-of-life versions
3. Looks for S3 buckets and Azure storage named after the company
4. Scores the findings and writes a report for the deal team

**Requirements:**
- subfinder, httpx
- jq, curl
- Optional: amass, the GitHub CLI, a SecurityTrails API key, dnsx for brute forcing

See the [M&A Due Diligence scenario](/scenarios/ma-due-diligence) for step-by-step use.

### 🐛 bug_bounty_recon.sh
**Purpose:** Scope-aware target mapping for a bug bounty program  
**Download:** [bug_bounty_recon.sh](/scripts/bug_bounty_recon.sh)  
**Usage:** `./bug_bounty_recon.sh program scope.txt`

**What it does:**
1. Reads in-scope and `!`-prefixed out-of-scope entries from the scope file
2. Finds in-scope subdomains and drops out-of-scope ones
3. Flags high-value hosts (APIs, admin, staging, auth, …) and groups live ones by technology
4. Writes a test plan with nuclei commands, all rate limited

**Requirements:**
- subfinder, httpx
- jq, curl
- amass (optional), nuclei (for the test plan)

See the [Bug Bounty scenario](/scenarios/bug-bounty) for step-by-step use.

### 🔒 compliance_audit.sh
**Purpose:** External evidence collection for SOC 2, PCI DSS and similar audits  
**Download:** [compliance_audit.sh](/scripts/compliance_audit.sh)  
**Usage:** `./compliance_audit.sh "Company" domains.txt [SOC2|PCI-DSS|HIPAA]`

**What it does:**
1. Builds an asset inventory from your root domains (subfinder, httpx)
2. Scores security headers on every web service
3. Records TLS protocol versions and certificate expiry (testssl.sh, or openssl)
4. Lists login pages and whether they show an MFA indicator
5. Writes an evidence summary and a SHA-256 manifest of the evidence

**Requirements:**
- subfinder
- httpx
- jq, curl
- testssl.sh (optional; openssl is used without it)

See the [Compliance Audit scenario](/scenarios/compliance-audit) for step-by-step use.

## Installation Guide

### Quick Setup (Ubuntu/Debian)
```bash
# Install Go tools
go install github.com/owasp-amass/amass/v4/...@master
go install github.com/projectdiscovery/httpx/cmd/httpx@latest
go install github.com/sensepost/gowitness@latest

# Install system tools
sudo apt update
sudo apt install nmap python3 python3-pip

# Install Python dependencies
pip3 install requests
```

### Quick Setup (macOS)
```bash
# Install Go tools (same as above)
go install github.com/owasp-amass/amass/v4/...@master
go install github.com/projectdiscovery/httpx/cmd/httpx@latest
go install github.com/sensepost/gowitness@latest

# Install system tools
brew install nmap python3

# Install Python dependencies
pip3 install requests
```

## Usage Examples

### Basic Domain Assessment
```bash
# Run complete scan
./basic_asm_scan.sh target.com

# Results will be in: asm_results_YYYYMMDD_HHMMSS/
```

### Continuous Monitoring Setup
```bash
# Create monitoring list
cat > monitor_urls.txt << EOF
https://company.com
https://app.company.com
https://api.company.com
https://admin.company.com
EOF

# Initial baseline
python3 monitor_changes.py monitor_urls.txt

# Set up daily monitoring (add to crontab)
0 9 * * * cd /path/to/asm-cheatsheet/scripts && python3 monitor_changes.py monitor_urls.txt
```

### Integration with Existing Workflows
```bash
# Use with existing subdomain lists
httpx -l existing_subdomains.txt -o live_hosts.txt
gowitness scan file -f live_hosts.txt --write-db

# Monitor specific endpoints
echo "https://target.com/admin" > critical_urls.txt
python3 monitor_changes.py critical_urls.txt critical_baseline.json critical_changes.json
```

## Output Formats

### basic_asm_scan.sh Output
```
asm_results_20250601_223000/
├── subdomains.txt          # Discovered subdomains
├── live_hosts.txt          # Live web services
├── hosts_for_nmap.txt      # Cleaned hostnames for nmap
├── nmap_scan.nmap          # Port scan results
├── nmap_scan.xml           # XML format results
├── gowitness.sqlite3       # Screenshot results (browse with: gowitness report server)
└── screenshots/            # Website screenshots
    └── *.jpeg
```

### monitor_changes.py Output
```json
{
  "url": "https://example.com",
  "change_detected": true,
  "old_hash": "abc123...",
  "new_hash": "def456...",
  "old_timestamp": "2025-01-01T12:00:00",
  "new_timestamp": "2025-01-01T18:00:00",
  "content_length_change": 150
}
```

## Security Considerations

- **Rate Limiting:** Scripts include delays to avoid overwhelming targets
- **User Agents:** Identify your scans appropriately
- **Scope:** Only scan domains you own or have permission to test
- **Logging:** Monitor script execution and results for anomalies

## Troubleshooting

### Common Issues

**"Command not found" errors:**
- Ensure Go tools are in your PATH: `export PATH=$PATH:$(go env GOPATH)/bin`
- Verify installations: `which amass httpx gowitness nmap`

**Permission denied:**
- Make scripts executable: `chmod +x *.sh *.py`
- Run nmap with sudo if needed for SYN scans

**Python import errors:**
- Install requests: `pip3 install requests`
- Use virtual environment if needed

**No results found:**
- Check domain spelling and DNS resolution
- Verify network connectivity
- Try with known working domains first

## Advanced Usage

### Integration with Workflows

These scripts are designed to work with the workflows described in [Practical Workflows](../examples/practical_workflows.md):

- **New Domain Assessment** - Use `basic_asm_scan.sh` for initial discovery
- **Continuous Monitoring** - Use `monitor_changes.py` for ongoing surveillance
- **Incident Response** - Rapid asset discovery during security incidents
- **Bug Bounty Reconnaissance** - Efficient target enumeration

### Enterprise Deployment

For enterprise use, consider:

1. **Containerization** - Deploy scripts in Docker containers
2. **Orchestration** - Use Kubernetes for scale
3. **CI/CD Integration** - Automate with GitHub Actions or Jenkins
4. **Monitoring** - Integrate with SIEM and alerting systems

See our [Case Studies](../examples/case_studies.md) for real-world enterprise implementations.

### Security Best Practices

⚠️ **Important**: Always follow our [Security Considerations](../resources/security_considerations.md):

- Only scan assets you own or have explicit permission to test
- Implement proper rate limiting to avoid overwhelming targets
- Use secure credential management for API keys
- Follow responsible disclosure practices for any findings

## Contributing

We welcome script contributions! See our [Contributing Guide](../CONTRIBUTING.md) for detailed information.

### Script Contribution Guidelines

1. **Follow naming convention**: `purpose_description.ext`
2. **Include comprehensive documentation** with usage examples
3. **Implement proper error handling** and logging
4. **Add security considerations** and rate limiting
5. **Test with safe targets** before submitting
6. **Update this README** with your script documentation

### High-Priority Script Needs

- **Cloud asset enumeration** automation
- **Threat intelligence integration** scripts
- **Report generation** and visualization tools
- **Multi-tool orchestration** frameworks
- **Compliance checking** automation

### Testing Requirements

All scripts must be tested with:
- Valid inputs and expected scenarios
- Invalid inputs and error conditions
- Rate limiting and timeout scenarios
- Different operating systems (Linux, macOS, Windows)
- Various network conditions

For detailed testing guidelines, see our [Contributing Guide](../CONTRIBUTING.md#testing-standards).
