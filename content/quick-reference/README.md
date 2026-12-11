# Quick Reference

The commands you'll reach for most often, in the order you'd use them. Every command that sends traffic to a target needs that target owner's permission. Passive commands are marked as such.

New to this? Start with [Getting Started](../getting-started.md), which explains each step.

## Find subdomains

```bash
# Passive: queries public sources, sends nothing to the target
subfinder -d example.com -all -silent -o subdomains.txt

# Passive: a second source set, then merge and de-duplicate
amass enum -d example.com
amass subs -names -d example.com -o amass.txt
sort -u subdomains.txt amass.txt -o subdomains.txt

# Passive: certificate transparency logs, with no tools beyond curl and jq
curl -s "https://crt.sh/?q=%25.example.com&output=json" \
  | jq -r '.[].name_value' | sed 's/^\*\.//' | sort -u
```

## Find what's live

```bash
# Status, page title and technology for every subdomain, at 10 requests/second
httpx -l subdomains.txt -silent -status-code -title -tech-detect -rate-limit 10 -o live.txt

# Only the responses worth a closer look: OK, unauthorized, forbidden
httpx -l subdomains.txt -silent -mc 200,401,403 -rate-limit 10 -o interesting.txt

# Just the URLs, for the tools below
cut -d' ' -f1 live.txt > urls.txt
```

## Screenshot everything

```bash
gowitness scan file -f urls.txt    # one JPEG per URL, in ./screenshots
```

## Scan ports

```bash
# nmap wants hostnames, not URLs: strip the scheme, port and path
sed -E 's#^[a-z]+://##; s#[:/].*$##' urls.txt | sort -u > hosts.txt

# The 100 most common ports, gently
nmap -iL hosts.txt --top-ports 100 -T2 -oN ports.txt

# Only the ports that should almost never face the internet
nmap -iL hosts.txt -p 22,23,3389,3306,5432,1433,27017,6379,9200 --open -oN risky.txt
```

## Check for common exposures

```bash
# Exposed config files, backups and debug pages (nuclei's "exposure" templates)
nuclei -l urls.txt -tags exposure -rate-limit 10

# Login and admin panels
nuclei -l urls.txt -tags panel -rate-limit 10
```

## Search third-party data

```bash
# Passive: Shodan's view of the domain (needs an API key: shodan init <key>)
shodan search 'hostname:example.com' --fields ip_str,port,product

# Passive: public code on GitHub that mentions the domain alongside a secret
gh api -X GET search/code -f q='"example.com" password' --jq '.items[].html_url'
```

For more GitHub queries, see [GitHub Leak Queries](../examples/github_leak_queries.md).

## Check cloud storage you're assessing

```bash
# Does an S3 bucket allow anonymous listing?
aws s3 ls s3://bucket-name --no-sign-request

# Does an Azure blob container allow anonymous listing?
curl -s "https://ACCOUNT.blob.core.windows.net/CONTAINER?restype=container&comp=list"
```

## Find more

| You want | Go to |
|---|---|
| A command for a specific tool | [Commands](../resources/command_cheatsheet.md) |
| To compare tools | [Recon tools](../tools/recon_tools.md) and [cloud tools](../tools/cloud_enum_tools.md) |
| A procedure for a situation (incident, audit, acquisition) | [Scenarios](scenario-cards.md) |
| A step-by-step job, such as a subdomain takeover sweep | [Workflows](../examples/practical_workflows.md) |
| To run all of this as one script | [Automation Scripts](../scripts/README.md) |
| Practice deciding what matters | [Labs](/labs) |
| The legal and ethical rules | [Security Considerations](../resources/security_considerations.md) |

Questions, or found a command that doesn't work? Ask in [Discussions](https://github.com/Ap6pack/asm-cheatsheet/discussions), or [open an issue](https://github.com/Ap6pack/asm-cheatsheet/issues).
