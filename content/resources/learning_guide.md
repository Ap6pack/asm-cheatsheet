# ASM Learning Guide

Twelve modules in three tracks, from your first passive scan to running ASM as a programme. Each module lists its prerequisites, time commitment, objectives and the success criteria that mark it complete.

## Skill Level Assessment

### Beginner Level
**You are here if you:**
- Have basic command line experience
- Understand basic networking concepts (IP, DNS, HTTP)
- Want to learn security reconnaissance
- Are new to ASM tools and techniques

**Time to Intermediate:** 2-4 weeks with consistent practice

### Intermediate Level
**You are here if you:**
- Comfortable with multiple ASM tools
- Can write basic automation scripts
- Understand security concepts and vulnerabilities
- Have experience with APIs and data analysis

**Time to Advanced:** 1-3 months with focused learning

### Advanced Level
**You are here if you:**
- Design and implement enterprise ASM programs
- Develop custom tools and integrations
- Lead security teams and make strategic decisions
- Contribute to open-source security projects

## Learning Pathways

### Beginner Track: Foundation Building

#### Module 1: ASM Fundamentals (2-3 hours)
**Prerequisites:** Basic computer literacy
**Difficulty:** Beginner
**Time Commitment:** 2-3 hours

**Learning Objectives:**
- Understand what ASM is and why it matters
- Learn the difference between ASM and traditional vulnerability scanning
- Identify the core components of an ASM program

**Resources:**
- [ASM Fundamentals](asm_fundamentals.md)
- [ASM Fundamentals - Glossary](asm_fundamentals.md#glossary)
- [Case Studies](../examples/case_studies.md)

**Hands-On Activities:**
1. Read the ASM and vulnerability management comparison (15 min)
2. Read one case study and note which of the six components it uses (30 min)
3. Take the Module 1 knowledge check (15 min)

**Success Criteria:**
- [ ] Can explain ASM in your own words
- [ ] Understand the 6 core ASM phases
- [ ] Know when to use ASM vs traditional scanning

---

#### Module 2: Environment Setup (1-2 hours)
**Prerequisites:** Module 1 completed
**Difficulty:** Beginner
**Time Commitment:** 1-2 hours

**Learning Objectives:**
- Set up a safe testing environment
- Install essential ASM tools
- Configure API keys for enhanced functionality

**Resources:**
- [Getting Started - Install the Tools](../getting-started.md#2-install-the-tools-10-minutes)
- [Security Considerations](security_considerations.md#legal-and-ethical-framework)

**Hands-On Activities:**
1. Set up virtual machine or isolated environment (30 min)
2. Install Go, Python, and package managers (20 min)
3. Install basic tools: Amass, httpx, nmap (30 min)
4. Configure API keys for Shodan, GitHub (20 min)

**Success Criteria:**
- [ ] Working ASM environment established
- [ ] All basic tools installed and functional
- [ ] API keys configured and tested

---

#### Module 3: Your First ASM Scan (1 hour)
**Prerequisites:** Module 2 completed
**Difficulty:** Beginner
**Time Commitment:** 1 hour

**Learning Objectives:**
- Perform passive subdomain discovery
- Identify live web services
- Take screenshots for visual reconnaissance
- Understand scan output and results

**Resources:**
- [Getting Started - Run the Scan](../getting-started.md#3-run-the-scan-10-minutes)
- [Recon Tools - Amass](../tools/recon_tools.md#amass)

**Hands-On Activities:**
1. Choose a safe target domain (your own or authorized) (5 min)
2. Run passive subdomain enumeration (15 min)
3. Probe for live web services (10 min)
4. Take screenshots of discovered services (15 min)
5. Analyze and document results (15 min)

**Success Criteria:**
- [ ] Successfully discovered subdomains
- [ ] Identified live web services
- [ ] Generated screenshots
- [ ] Can interpret scan results

---

#### Module 4: Basic Tool Mastery (3-4 hours)
**Prerequisites:** Module 3 completed
**Difficulty:** Beginner
**Time Commitment:** 3-4 hours

**Learning Objectives:**
- Master essential ASM tools
- Understand tool-specific options and configurations
- Learn when to use each tool

**Resources:**
- [Recon Tools Documentation](../tools/recon_tools.md)
- [Screenshot Tools Guide](../tools/screenshots.md)
- [Command Cheat Sheet](command_cheatsheet.md)

**Hands-On Activities:**
1. **Amass Deep Dive** (45 min)
   - Passive vs active enumeration
   - Configuration file setup
   - Data source integration
2. **httpx Exploration** (30 min)
   - Technology detection
   - Response analysis
   - Filtering and output options
3. **nmap Fundamentals** (60 min)
   - Port scanning techniques
   - Service version detection
   - Output formats
4. **Screenshot Tools** (45 min)
   - GoWitness vs EyeWitness comparison
   - Bulk screenshot processing
   - Report generation

**Success Criteria:**
- [ ] Comfortable with all basic tools
- [ ] Can configure tools for specific needs
- [ ] Understand tool output formats

---

#### Module 5: Legal and Ethical Foundations (1 hour)
**Prerequisites:** Any previous module
**Difficulty:** Beginner
**Time Commitment:** 1 hour

**Learning Objectives:**
- Understand legal boundaries and requirements
- Learn responsible disclosure practices
- Implement ethical scanning practices

**Resources:**
- [Security Considerations - Legal Framework](security_considerations.md#legal-and-ethical-framework)
- [Getting Started - Pick a Target](../getting-started.md#1-pick-a-target-youre-allowed-to-scan)

**Hands-On Activities:**
1. Review legal requirements in your jurisdiction (20 min)
2. Create authorization documentation template (15 min)
3. Practice responsible disclosure workflow (15 min)
4. Set up ethical scanning configurations (10 min)

**Success Criteria:**
- [ ] Understand legal requirements
- [ ] Have authorization templates ready
- [ ] Know responsible disclosure process

---

### Intermediate Track: Skill Development

#### Module 6: Advanced Tool Usage (4-5 hours)
**Prerequisites:** Beginner track completed
**Difficulty:** Intermediate
**Time Commitment:** 4-5 hours

**Learning Objectives:**
- Master advanced tool configurations
- Integrate multiple tools in workflows
- Optimize performance and accuracy

**Resources:**
- [Recon Tools - Advanced Techniques](../tools/recon_tools.md)
- [Cloud Enumeration Tools](../tools/cloud_enum_tools.md)
- [Tooling Changes and Migrations](modern_tools_update.md)

**Hands-On Activities:**
1. **Advanced Amass Configuration** (60 min)
   - Custom data sources
   - Database operations
   - Visualization generation
2. **Cloud Asset Discovery** (90 min)
   - AWS/Azure/GCP enumeration
   - CloudEnum and Scout Suite
   - S3 bucket discovery
3. **Tool Integration Workflows** (90 min)
   - Chaining tools with pipes
   - Data format conversion
   - Result correlation

**Success Criteria:**
- [ ] Can configure advanced tool options
- [ ] Successfully integrate multiple tools
- [ ] Understand cloud enumeration techniques

---

#### Module 7: Automation and Scripting (5-6 hours)
**Prerequisites:** Module 6 completed
**Difficulty:** Intermediate
**Time Commitment:** 5-6 hours

**Learning Objectives:**
- Create automation scripts for common tasks
- Implement continuous monitoring
- Build custom workflows

**Resources:**
- [Automation Scripts](../scripts/README.md)
- [Change Tracking Techniques](../examples/change_tracking.md)
- [Security Considerations - Rate Limiting](security_considerations.md#1-rate-limiting-and-respectful-scanning)

**Hands-On Activities:**
1. **Basic Automation Script** (90 min)
   - Modify [basic_asm_scan.sh](../scripts/basic_asm_scan.sh)
   - Add error handling and logging
   - Implement rate limiting
2. **Change Monitoring Setup** (120 min)
   - Deploy [monitor_changes.py](../scripts/monitor_changes.py)
   - Configure baseline establishment
   - Set up alerting mechanisms
3. **Custom Workflow Development** (90 min)
   - Design domain-specific workflow
   - Implement parallel processing
   - Add result aggregation

**Success Criteria:**
- [ ] Created functional automation scripts
- [ ] Implemented change monitoring
- [ ] Built custom ASM workflow

---

#### Module 8: Data Analysis and Reporting (3-4 hours)
**Prerequisites:** Module 7 completed
**Difficulty:** Intermediate
**Time Commitment:** 3-4 hours

**Learning Objectives:**
- Analyze ASM data for insights
- Create meaningful reports
- Implement data visualization

**Resources:**
- [Building Your Own ASM Stack](../guides/building_your_own_asm_stack.md)
- [Screenshot Tools - Report Generation](../tools/screenshots.md)

**Hands-On Activities:**
1. **Data Processing** (90 min)
   - Parse tool outputs
   - Correlate findings across tools
   - Identify patterns and anomalies
2. **Report Generation** (90 min)
   - Create HTML/PDF reports
   - Add visualizations and charts
   - Implement executive summaries

**Success Criteria:**
- [ ] Can analyze complex ASM datasets
- [ ] Generate professional reports
- [ ] Create actionable insights

---

#### Module 9: Threat Intelligence Integration (3-4 hours)
**Prerequisites:** Module 8 completed
**Difficulty:** Intermediate
**Time Commitment:** 3-4 hours

**Learning Objectives:**
- Integrate threat intelligence feeds
- Correlate ASM findings with threat data
- Prioritize findings based on threat context

**Resources:**
- [Integrating Threat Intelligence](../guides/integrating_threat_intel.md)
- [API Documentation](README.md#api-documentation)

**Hands-On Activities:**
1. **Threat Feed Integration** (120 min)
   - Configure threat intelligence APIs
   - Parse and normalize threat data
   - Correlate with ASM findings
2. **Risk Prioritization** (60 min)
   - Implement scoring algorithms
   - Create risk matrices
   - Generate prioritized findings

**Success Criteria:**
- [ ] Successfully integrated threat feeds
- [ ] Can correlate threats with assets
- [ ] Implemented risk-based prioritization

---

### Advanced Track: Mastery and Leadership

#### Module 10: Enterprise ASM Architecture (6-8 hours)
**Prerequisites:** Intermediate track completed
**Difficulty:** Advanced
**Time Commitment:** 6-8 hours

**Learning Objectives:**
- Design enterprise-scale ASM programs
- Implement distributed scanning architectures
- Manage large-scale data processing

**Resources:**
- [Building Your Own ASM Stack - Advanced](../guides/building_your_own_asm_stack.md)
- [Tooling Changes - Workflow Integration](modern_tools_update.md#modern-workflow-integration)

**Hands-On Activities:**
1. **Architecture Design** (180 min)
   - Design scalable ASM architecture
   - Plan data flow and storage
   - Define API interfaces
2. **Implementation** (240 min)
   - Deploy distributed scanning
   - Implement data aggregation
   - Set up monitoring and alerting

**Success Criteria:**
- [ ] Designed enterprise ASM architecture
- [ ] Implemented scalable solution
- [ ] Demonstrated performance at scale

---

#### Module 11: Custom Tool Development (8-10 hours)
**Prerequisites:** Module 10 completed
**Difficulty:** Advanced
**Time Commitment:** 8-10 hours

**Learning Objectives:**
- Develop custom ASM tools
- Contribute to open-source projects
- Implement novel reconnaissance techniques

**Resources:**
- [Tooling Changes - Emerging Technologies](modern_tools_update.md#emerging-technologies)
- [Security Considerations - Tool Development](security_considerations.md#tool-specific-security-configurations)

**Hands-On Activities:**
1. **Tool Design** (120 min)
   - Identify gaps in existing tools
   - Design custom solution
   - Plan implementation approach
2. **Development** (360 min)
   - Implement core functionality
   - Add error handling and logging
   - Create documentation
3. **Testing and Optimization** (120 min)
   - Performance testing
   - Security review
   - Community feedback

**Success Criteria:**
- [ ] Developed functional custom tool
- [ ] Implemented security best practices
- [ ] Created comprehensive documentation

---

#### Module 12: Program Management and Strategy (4-5 hours)
**Prerequisites:** Module 11 completed
**Difficulty:** Advanced
**Time Commitment:** 4-5 hours

**Learning Objectives:**
- Lead enterprise ASM programs
- Develop strategic roadmaps
- Manage cross-functional teams

**Resources:**
- [ASM Fundamentals - EASM, CAASM and CTEM](asm_fundamentals.md#easm-caasm-and-ctem)
- [Security Considerations - Compliance Frameworks](security_considerations.md#compliance-frameworks)
- [Tooling Changes - Best Practices](modern_tools_update.md#best-practices-for-modern-asm)

**Hands-On Activities:**
1. **Program Strategy** (120 min)
   - Develop ASM program charter
   - Create implementation roadmap
   - Define success metrics
2. **Team Leadership** (90 min)
   - Design training programs
   - Create operational procedures
   - Implement quality assurance
3. **Stakeholder Management** (90 min)
   - Executive reporting frameworks
   - Risk communication strategies
   - Budget planning and justification

**Success Criteria:**
- [ ] Created comprehensive ASM strategy
- [ ] Developed team leadership skills
- [ ] Implemented program management practices

---

## Find Your Way by Topic

| Topic | Beginner | Intermediate | Advanced |
|---|---|---|---|
| Concepts | [Module 1](#module-1-asm-fundamentals-2-3-hours), [ASM Fundamentals](asm_fundamentals.md) | | [Module 12](#module-12-program-management-and-strategy-4-5-hours), [EASM, CAASM and CTEM](asm_fundamentals.md#easm-caasm-and-ctem) |
| Subdomain discovery | [Module 3](#module-3-your-first-asm-scan-1-hour), [Recon Tools](../tools/recon_tools.md) | [Module 6](#module-6-advanced-tool-usage-4-5-hours), [Command Cheat Sheet](command_cheatsheet.md) | [Module 11](#module-11-custom-tool-development-8-10-hours), [Modern ASM Toolchain](../tools/modern_tools.md) |
| Automation | [Module 4](#module-4-basic-tool-mastery-3-4-hours), [Automation Scripts](../scripts/README.md) | [Module 7](#module-7-automation-and-scripting-5-6-hours), [Change Tracking](../examples/change_tracking.md) | [Module 10](#module-10-enterprise-asm-architecture-6-8-hours), [Building Your Own ASM Stack](../guides/building_your_own_asm_stack.md) |
| Cloud | [Module 4](#module-4-basic-tool-mastery-3-4-hours), [Cloud Tools](../tools/cloud_enum_tools.md) | [Module 6](#module-6-advanced-tool-usage-4-5-hours), [Cloud Tools](../tools/cloud_enum_tools.md) | [Module 10](#module-10-enterprise-asm-architecture-6-8-hours), [Advanced Techniques](../quick-reference/advanced-techniques.md) |
| Prioritisation | [Module 3](#module-3-your-first-asm-scan-1-hour), [Getting Started](../getting-started.md#4-read-the-results) | [Module 9](#module-9-threat-intelligence-integration-3-4-hours), [Integrating Threat Intelligence](../guides/integrating_threat_intel.md) | [Module 12](#module-12-program-management-and-strategy-4-5-hours) |
| Legal and ethics | [Module 5](#module-5-legal-and-ethical-foundations-1-hour), [Security Considerations](security_considerations.md) | | |

## Pacing

The module estimates add up to roughly 8-11 hours for the Beginner track,
15-19 hours for the Intermediate track and 18-23 hours for the Advanced track.
A few focused hours a week gets most people through the Beginner track in two
to three weeks. Practising on your own domain between modules matters more
than finishing quickly.

## Check Your Progress

Each module ends with a knowledge check on the website. Beyond the quizzes,
these checklists describe what you should be able to do at the end of each
track.

### Beginner Track Complete
- [ ] Explain what ASM covers and how it differs from vulnerability scanning
- [ ] Run a passive discovery scan against a domain you are authorised to test
- [ ] Use Amass or subfinder, httpx and nmap, and read their output
- [ ] State the legal and ethical limits on what you scan

### Intermediate Track Complete
- [ ] Tune tools for coverage and rate limits
- [ ] Automate a repeatable scan and detect changes between runs
- [ ] Prioritise findings using exploitation data such as CISA KEV and EPSS
- [ ] Produce a report a non-specialist can act on

### Advanced Track Complete
- [ ] Design an ASM pipeline that scales across many domains and cloud accounts
- [ ] Build or extend a tool where existing ones fall short
- [ ] Run ASM as a programme with owners, metrics and remediation SLAs

## Practical Projects

### Beginner Project: Personal Domain Assessment
**Time:** 4-6 hours
**Objective:** Assess a domain you own from the outside.
**Deliverables:**
- Subdomain inventory
- Service fingerprinting results
- Screenshot gallery
- A short findings report

### Intermediate Project: Automated Monitoring
**Time:** 15-20 hours
**Objective:** Monitor several domains you own on a schedule.
**Deliverables:**
- Scheduled scanning scripts
- Change detection with a stored baseline
- Alerts for new hosts, ports and certificates
- A history you can query for trends

### Advanced Project: ASM Pipeline
**Time:** 40-60 hours
**Objective:** Design and build a scalable ASM pipeline.
**Deliverables:**
- Architecture documentation
- Distributed or queued scanning
- A data store and an API over it
- A dashboard or report for asset owners

## Keep Learning

- **Practise in the labs:** the [incident-replay and triage labs](https://asm-cheatsheet.vercel.app/labs) turn these skills into decisions.
- **Follow your tools:** watch the release notes of the tools you rely on. Flags and data sources change between versions.
- **Community:** OWASP chapters, BSides events and [GitHub Discussions](https://github.com/Ap6pack/asm-cheatsheet/discussions) for questions about this project.
