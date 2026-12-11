# Build Your Own ASM Stack

This guide walks you through creating an open-source, self-hosted Attack Surface Management (ASM) system using practical tools and automation.

---

## Overview

An ASM stack should:

- Discover known and unknown assets  
- Monitor for changes to services or applications  
- Integrate threat intel and credential leak detection  
- Provide visual and historical context  
- Be automatable and modular  

---

## 1. Asset Discovery

Use these tools to map your external presence:

| Tool      | Function                                           |
|-----------|----------------------------------------------------|
| Amass     | Subdomain enumeration and DNS mapping              |
| Subfinder | Fast passive subdomain discovery                   |
| Shodan    | Port and banner search across the internet         |
| CT Logs   | Enumerate SAN and commonName fields in certs       |

---

## 2. Port and Service Enumeration

Find open ports fast with masscan, then have nmap identify the services on just
those hosts and ports:

```bash
# 1. Fast discovery of open ports (list output: "open tcp 8080 10.0.0.5 <timestamp>")
masscan -p1-65535 YOUR-IP-RANGE --rate=10000 -oL masscan.txt

# 2. Pull out the hosts and ports masscan found
awk '$1 == "open" {print $4}' masscan.txt | sort -u > hosts.txt
ports=$(awk '$1 == "open" {print $3}' masscan.txt | sort -un | paste -sd, -)

# 3. Service and version detection on only those hosts and ports
if [ -n "$ports" ]; then
  nmap -iL hosts.txt -p "$ports" -sV -oA nmap-output
else
  echo "masscan found no open ports"
fi
```

> **Don't feed masscan's `-oG` file straight to `nmap -iL`.** `-iL` expects a plain
> list of targets. Given grepable output, nmap rejects most of each line but reads
> masscan's Unix timestamps (e.g. `1796855234`) as IPv4 addresses
> (`107.25.213.194`) — and scans those unrelated third-party hosts. It also scans
> its default ports rather than the ones masscan found.

Use `httpx` to find live web services.

---

## 3. Screenshot and Visual Change Tracking

Automate screenshots and compare UI changes over time:

* Tools: gowitness, EyeWitness
* Schedule daily runs and hash page output for diffs

```bash
gowitness scan file -f urls.txt --write-db
gowitness report server   # browse results at http://127.0.0.1:7171
```

---

## 4. Historical and Risk Tracking

Ingest data into Elasticsearch or SQLite:

* Use Logstash or custom Python scripts
* Visualize with Kibana or Grafana
* Track:

  * Asset deltas (added or removed)
  * Port state changes
  * Web page hash diffs
  * Vulnerability matches

---

## 5. Credential Leak Monitoring

Look for secrets and credentials that belong to your organisation:

* Scan your organisation's public repositories with TruffleHog or Gitleaks:
  `trufflehog github --org=your-org --results=verified`
* Search public code for your domains and internal hostnames with GitHub code search
* Check staff email addresses against breach data with the Have I Been Pwned domain search
  (verify domain ownership first)

Flag findings tied to your asset inventory, and rotate any secret you find before you
investigate how it leaked.

---

## 6. Threat Intelligence Correlation

Map external CVEs, malware TTPs, or IOC feeds against your assets:

* Use feed aggregators: MISP, OpenCTI, IntelOwl
* Parse indicators and match on:

  * IP addresses
  * URLs
  * Component versions

---

## 7. Automation and Alerts

* Schedule tools using cron or systemd timers
* Alert via Slack, email, or dashboards
* Maintain scope and asset config in YAML or JSON

---

## Example Stack

* Recon: Amass, Shodan, Subfinder
* Port Scan: Masscan, Nmap
* Web: httpx, gowitness
* Secrets: TruffleHog, Gitleaks
* Data: Elasticsearch + Kibana
* Alerting: Slack via webhook
* Scripts: Python or Bash