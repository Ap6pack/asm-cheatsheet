# ASM Fundamentals

What attack surface management is, how it differs from vulnerability management, where
EASM, CAASM and CTEM fit, and the terms the rest of this project uses.

## What ASM Is

An organisation's **attack surface** is everything an attacker could try to use against
it: domains, IP addresses, web applications, APIs, cloud storage, exposed code, and the
people and suppliers connected to them. The **external** attack surface is the part that
can be reached from the internet.

**Attack surface management** is the continuous discovery, inventory and prioritisation
of that surface, including the assets nobody remembers deploying. It answers three
questions, and keeps answering them as things change:

1. What do we have that's exposed?
2. Which of it matters most right now?
3. What changed since we last looked?

The emphasis on *unknown* assets is what sets ASM apart. Attackers don't limit themselves
to the asset register. The forgotten staging server, the marketing site on a personal
cloud account, the subsidiary's mail gateway: these are where breaches often start, and
they're exactly what scoped testing misses.

## The Six Components

This project groups ASM work into six components. Each later module and tool page maps to
one or more of them.

| Component | What it covers |
|---|---|
| **Discovery** | Finding domains, subdomains, IP ranges, cloud assets and APIs: certificate transparency, passive DNS, search engines, cloud provider APIs |
| **Enumeration** | Fingerprinting what you found: open ports, services, technologies, endpoints |
| **Historical Data** | Tracking changes over time, so new and removed assets stand out |
| **Threat Intelligence** | Matching assets against known-exploited vulnerabilities, leaked credentials and attacker activity |
| **Phishing Risks** | Lookalike domains, email security records (SPF, DKIM, DMARC) and exposed staff details that support social engineering |
| **Reporting** | Turning findings into ranked, owned work: dashboards, screenshots, tickets |

## ASM and Vulnerability Management

The two are complementary. Vulnerability management goes deep on assets you already know
about. ASM goes wide to find the ones you don't, and decides where depth is needed.

| | ASM | Vulnerability management |
|---|---|---|
| **Starting point** | An organisation: names, brands, domains | A defined list of hosts or ranges |
| **Finds unknown assets** | Yes, that's its main purpose | No: it scans only what's in scope |
| **Viewpoint** | Outside-in, as an attacker sees it | Usually inside-out, often with credentials |
| **Depth per asset** | Shallow: what's exposed and what it runs | Deep: missing patches and misconfigurations |
| **Change detection** | Core to the practice | Comparison between scan cycles at most |
| **Typical cadence** | Continuous or daily | Weekly, monthly or per release |
| **Output** | An inventory, changes and exposures | A list of vulnerabilities per host |

A mature programme feeds ASM discoveries into the vulnerability scanner's scope, so that a
newly found host doesn't stay unscanned.

## EASM, CAASM and CTEM

These acronyms come mostly from analysts and vendors. They describe overlapping parts of
the same job.

**EASM (External Attack Surface Management)** is ASM limited to what's reachable from the
internet, discovered from the outside. Most of this project is EASM.

**CAASM (Cyber Asset Attack Surface Management)** builds the inventory from the inside
instead: it pulls asset data from tools the organisation already runs (cloud APIs,
endpoint agents, identity providers, CMDBs) and reconciles them. Comparing the CAASM view
with the EASM view is one of the most productive exercises in ASM: anything visible from
outside but missing from the internal inventory is shadow IT, and anything in the inventory
that DNS still points at after it was decommissioned may be a takeover risk.

**CTEM (Continuous Threat Exposure Management)** is a programme framework Gartner
introduced in 2022. It wraps discovery in a repeating cycle of five stages:

1. **Scoping:** decide which parts of the business the cycle covers, based on what matters
   to it.
2. **Discovery:** find the assets in scope and their exposures. ASM tooling does most of
   this.
3. **Prioritisation:** rank exposures by exploitability, business impact and existing
   controls, not by severity score alone.
4. **Validation:** confirm that an attacker could really use the exposure, and that
   defences would or wouldn't stop them: penetration testing, attack simulation,
   red teaming.
5. **Mobilisation:** get the fix made, which means agreeing ownership and timelines with
   the teams who have to do the work.

ASM is the engine of the discovery stage and feeds prioritisation. CTEM's contribution is
the other three stages: an agreed scope, proof that a finding is real, and a route to a fix.

## Quick Wins

Four exercises that find real problems in most organisations within a day, using only
passive sources:

- **Certificate transparency.** Every public TLS certificate is logged. Searching the logs
  for your domains lists hostnames nobody announced. See
  [Getting Started](../getting-started.md).
- **Dangling DNS.** Records that point at deleted cloud resources can be claimed by
  someone else. Check CNAMEs that point at cloud services against what you still own.
- **Exposed admin interfaces.** Login pages for admin panels, databases and CI systems
  that should be on a private network.
- **Leaked secrets.** API keys and passwords in public code repositories. See
  [GitHub Leak Queries](../examples/github_leak_queries.md).

## Glossary

**Asset discovery**: Finding the digital assets (domains, IP addresses, services,
applications) that belong to an organisation.

**Attack surface**: Every point where an attacker could try to enter data into, or
extract data from, an organisation's systems.

**Banner grabbing**: Reading the identifying text a service sends when you connect, to
learn its software and version.

**Certificate transparency (CT)**: Public, append-only logs of TLS certificates. Browsers
require certificates to be logged, which makes CT a reliable source of hostnames.

**Dangling DNS record**: A DNS record that points at a resource that no longer exists,
such as a deleted cloud storage bucket. Often leads to subdomain takeover.

**EPSS (Exploit Prediction Scoring System)**: FIRST's daily estimate of the probability
that a CVE will be exploited in the next 30 days.

**External attack surface**: The part of the attack surface reachable from the internet.

**Fingerprinting**: Identifying the software, version and configuration of a service.

**KEV (Known Exploited Vulnerabilities)**: CISA's catalogue of vulnerabilities with
evidence of exploitation in the wild.

**OSINT (open-source intelligence)**: Intelligence gathered from publicly available
sources.

**Passive DNS**: Historical records of DNS answers collected by observers, showing what a
name resolved to and when.

**Passive reconnaissance**: Gathering information without sending traffic to the target,
for example from CT logs, passive DNS or search engines.

**Active reconnaissance**: Gathering information by interacting with the target directly,
for example port scanning or web crawling. Needs authorisation.

**Port scanning**: Probing a host to find which network ports accept connections.

**Scope**: The assets you're authorised to test, agreed in writing before you start.

**Service enumeration**: Identifying the services running on open ports.

**Shadow IT**: Systems and services used by an organisation without the knowledge or
control of its IT or security teams.

**Subdomain enumeration**: Finding the subdomains of a domain, passively or by brute force.

**Subdomain takeover**: Gaining control of a subdomain by claiming the resource its
dangling DNS record points at.

**Threat intelligence**: Evidence-based knowledge about threats, such as attacker tools,
infrastructure and the vulnerabilities they exploit, used to inform decisions.
