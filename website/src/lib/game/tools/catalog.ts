/**
 * What each tool is, in game terms: the card a learner collects when a level
 * unlocks it, and the text `help` and `man` print. Basic shell utilities are
 * always available; the ASM tools unlock level by level.
 */

export type ToolKind = "passive" | "active" | "utility";

export interface ToolCard {
  name: string;
  /** One line for `help` and the card face. */
  summary: string;
  kind: ToolKind;
  /** How much traffic it sends to the target: 0 (none) to 3 (loud). */
  noise: 0 | 1 | 2 | 3;
  /** The command to try first. */
  example: string;
  /** Why an ASM analyst reaches for it. */
  why: string;
  /** Always available, never shown as a card. */
  basic?: boolean;
}

export const TOOL_CATALOG: ToolCard[] = [
  {
    name: "subfinder",
    summary: "find subdomains from passive sources",
    kind: "passive",
    noise: 0,
    example: "subfinder -d bramblebean.example -silent",
    why: "Asks public datasets (certificate logs, passive DNS) which names exist. The target never sees a packet.",
  },
  {
    name: "httpx",
    summary: "probe hosts for live web services",
    kind: "active",
    noise: 1,
    example: "httpx -l subs.txt -sc -title -td",
    why: "One polite request per host tells you what is running, what it is called and what it is built with.",
  },
  {
    name: "dig",
    summary: "look up DNS records",
    kind: "passive",
    noise: 0,
    example: "dig +short shop.bramblebean.example",
    why: "DNS shows where a name really points. A CNAME into a vendor means the vendor runs it.",
  },
  {
    name: "dnsx",
    summary: "resolve many names at once",
    kind: "passive",
    noise: 0,
    example: "dnsx -l subs.txt -cname -resp -silent",
    why: "Bulk DNS: which names still resolve, and which point at third parties or nothing at all.",
  },
  {
    name: "nmap",
    summary: "scan a host for open ports and services",
    kind: "active",
    noise: 3,
    example: "nmap -sV staging-api.bramblebean.example",
    why: "Finds services beyond the website: SSH, databases, admin panels. Loud, so only in scope.",
  },
  {
    name: "curl",
    summary: "fetch a URL (and query crt.sh)",
    kind: "passive",
    noise: 1,
    example: `curl -s "https://crt.sh/?q=%.bramblebean.example&output=json"`,
    why: "Certificate transparency logs list every certificate ever issued for a domain, old hosts included.",
  },
  {
    name: "jq",
    summary: "pull fields out of JSON",
    kind: "utility",
    noise: 0,
    example: `jq -r '.[].name_value'`,
    why: "Turns a wall of JSON into the list of names you actually want.",
  },
  {
    name: "anew",
    summary: "add only new lines to a file, and print them",
    kind: "utility",
    noise: 0,
    example: "subfinder -d kestrelfreight.example -silent | anew known.txt",
    why: "Change tracking in one word: run the same recon every day and see only what's new since yesterday.",
  },
  {
    name: "nuclei",
    summary: "scan hosts with vulnerability templates",
    kind: "active",
    noise: 2,
    example: "nuclei -l live.txt -s critical,high",
    why: "Thousands of community templates check for known CVEs, exposed files and misconfigurations. Filter by severity or the noise drowns the signal.",
  },
  {
    name: "asnmap",
    summary: "find the IP ranges an organisation owns",
    kind: "passive",
    noise: 0,
    example: `asnmap -org "Kestrel Freight" -silent`,
    why: "Registry data maps a company to its network ranges. Hosts there may have no public DNS name at all.",
  },
  {
    name: "mapcidr",
    summary: "expand an IP range into addresses",
    kind: "utility",
    noise: 0,
    example: "mapcidr -cidr 203.0.113.64/27 -silent",
    why: "Turns 203.0.113.64/27 into the 32 addresses inside it, ready for reverse DNS or a port scan.",
  },
  {
    name: "alterx",
    summary: "generate subdomain permutations",
    kind: "utility",
    noise: 0,
    example: "alterx -l subs.txt -silent | dnsx -silent",
    why: "Teams name things in patterns: api, api-staging, ml-api. alterx turns the names you know into the names you haven't found yet, and dnsx checks which exist.",
  },
  {
    name: "katana",
    summary: "crawl a web app for links and endpoints",
    kind: "active",
    noise: 2,
    example: "katana -u https://app.halcyonlabs.example -jc -silent",
    why: "Front-end JavaScript names every API it talks to. With -jc, katana reads it and lists endpoints no DNS dataset knows about.",
  },
  {
    name: "trufflehog",
    summary: "find secrets in git history",
    kind: "passive",
    noise: 1,
    example: "trufflehog git https://git.halcyonlabs.example/halcyon/agent-demo.git",
    why: "Scans every commit, not just the latest, and checks whether each key still works. A secret deleted last week is still in the history.",
  },
  {
    name: "cdncheck",
    summary: "tell CDN, cloud and WAF addresses apart",
    kind: "passive",
    noise: 0,
    example: "subfinder -d halcyonlabs.example -silent | cdncheck -resp",
    why: "Behind a CDN, an address is the provider's, not your client's. cdncheck says which, so you scan what's theirs and spot origins that skip the WAF.",
  },
  {
    name: "tlsx",
    summary: "read TLS certificates in bulk",
    kind: "active",
    noise: 1,
    example: "subfinder -d coralpoint.example -silent | tlsx -san -resp-only -silent",
    why: "A certificate lists every name it covers. Shared certificates reveal sister domains and acquisitions, and -expired, -self-signed and -mismatched catch broken TLS.",
  },
  {
    name: "gau",
    summary: "list URLs web archives remember",
    kind: "passive",
    noise: 0,
    example: "gau --subs tidewell.example",
    why: "The Wayback Machine, Common Crawl and others remember URLs a site stopped linking to years ago. Some of those endpoints still answer.",
  },
  {
    name: "subzy",
    summary: "check many subdomains for takeover",
    kind: "passive",
    noise: 1,
    example: "subzy run --targets subs.txt --hide_fails",
    why: "Matches each CNAME and response against known fingerprints of unclaimed cloud resources, so you can sweep hundreds of names for dangling DNS at once.",
  },
  {
    name: "naabu",
    summary: "fast port scanner",
    kind: "active",
    noise: 3,
    example: "naabu -list hosts.txt -exclude-cdn -silent",
    why: "Finds open ports across many hosts quickly. -exclude-cdn keeps it off CDN edges, where open ports belong to the provider, not your client.",
  },
  {
    name: "cloud_enum",
    summary: "find storage buckets by company keyword",
    kind: "passive",
    noise: 1,
    example: "cloud_enum -k example",
    why: "Tries likely bucket names in AWS, Azure and Google Cloud and reports which exist and which anyone can list. A keyword match isn't proof of ownership: check what's inside.",
  },
  {
    name: "uncover",
    summary: "query Shodan, Censys and friends",
    kind: "passive",
    noise: 0,
    example: "uncover -q 'ssl:\"Example Corp\"' -f host:port",
    why: "Search engines have already scanned the whole internet. Their indexes find services with no DNS name or CT entry, without you sending a packet.",
  },
  {
    name: "ffuf",
    summary: "fuzz for hidden paths",
    kind: "active",
    noise: 3,
    example: "ffuf -u https://host/FUZZ -w common.txt -ac",
    why: "Requests every word in a wordlist to find pages nobody links to. -ac auto-calibrates away catch-all responses.",
  },
  {
    name: "cloudlist",
    summary: "list assets from your cloud accounts",
    kind: "passive",
    noise: 0,
    example: "cloudlist -pc provider-config.yaml -silent",
    why: "Reads the inventory straight from AWS, Azure or GCP with read-only credentials: the source of truth to compare what's exposed against.",
  },
  {
    name: "bbot",
    summary: "run many recon modules in one scan",
    kind: "active",
    noise: 2,
    example: "bbot -t example.example -p subdomain-enum -rf passive -y",
    why: "Chains dozens of modules (passive sources, brute-forcing, web probing) and feeds each result into the next. Presets pick the modules; -rf passive keeps it quiet.",
  },
  {
    name: "notify",
    summary: "send results to Slack, Teams or email",
    kind: "utility",
    noise: 0,
    example: "... | anew known.txt | notify -silent",
    why: "Turns a pipeline into alerts. Put anew in front of it so you only hear about what's new.",
  },
  {
    name: "crontab",
    summary: "schedule a command to run every day",
    kind: "utility",
    noise: 0,
    example: "echo '0 6 * * * bash pipeline.sh' | crontab -",
    why: "A pipeline nobody runs finds nothing. cron runs it while you sleep.",
  },
  {
    name: "dnsrecon",
    summary: "enumerate a zone's records and try zone transfers",
    kind: "passive",
    noise: 1,
    example: "dnsrecon -d wrenfield.example -t axfr",
    why: "One misconfigured nameserver that allows zone transfers hands anyone the whole zone, internal names included.",
  },
  {
    name: "theHarvester",
    summary: "collect e-mail addresses and hosts from public sources",
    kind: "passive",
    noise: 0,
    example: "theHarvester -d wrenfield.example -b duckduckgo,bing,crtsh",
    why: "People are attack surface too: published addresses become phishing lists and password-spraying usernames.",
  },
  {
    name: "testssl.sh",
    summary: "test which TLS versions and ciphers a server offers",
    kind: "active",
    noise: 2,
    example: "testssl.sh --protocols pay.wrenfield.example",
    why: "A valid certificate isn't enough. Servers that still offer TLS 1.0 and 1.1 fail compliance checks and weaken every connection.",
  },
  {
    name: "shodan",
    summary: "read what internet-wide scanners recorded about a host",
    kind: "passive",
    noise: 0,
    example: "shodan host 198.51.100.20",
    why: "Shodan scans the whole internet so you don't have to. Its records are free to read, silent, and sometimes weeks old.",
  },
  {
    name: "whois",
    summary: "look up who registered a domain, and when",
    kind: "passive",
    noise: 0,
    example: "whois fernhollow.example",
    why: "A shared favicon or certificate is a lead. The registration record says whether the domain is yours, a partner's, or a copy registered last week.",
  },
  {
    name: "subjs",
    summary: "list the JavaScript files a page loads",
    kind: "active",
    noise: 1,
    example: "echo https://www.lanternfield.example | subjs",
    why: "Every script a page loads runs with the page's full power. Each third-party domain in that list is part of your attack surface, whoever owns it.",
  },
  {
    name: "apkleaks",
    summary: "pull URLs and secrets out of an Android app",
    kind: "passive",
    noise: 0,
    example: "apkleaks -f hollowmere-eats-4.2.apk",
    why: "Anyone can download your app and unpack it. Every host and key compiled into it is public, whether you meant it to be or not.",
  },
  {
    name: "zizmor",
    summary: "audit GitHub Actions workflows for dangerous patterns",
    kind: "passive",
    noise: 0,
    example: "zizmor quillmoor/sdk-python",
    why: "A build pipeline holds the keys to everything you ship. One workflow that runs a stranger's pull request with those keys is a way in.",
  },
  {
    name: "npm",
    summary: "npm view: ask the public registry about a package",
    kind: "passive",
    noise: 0,
    example: "npm view quillmoor-build-tools",
    why: "If your build asks for a package name nobody has published, the first stranger to publish it gets their code into your build.",
  },
  {
    name: "kubectl",
    summary: "ask a Kubernetes API server what an anonymous user can see",
    kind: "active",
    noise: 1,
    example: "kubectl get pods -A --server https://k8s-dev.saltmere.example:6443 --insecure-skip-tls-verify",
    why: "A cluster's API server controls every container in it. If it answers strangers, they control them too.",
  },
  {
    name: "crane",
    summary: "list and inspect images in a container registry",
    kind: "passive",
    noise: 0,
    example: "crane catalog registry.saltmere.example",
    why: "An image carries everything it was built with. If the registry is public, so is every key someone baked into an image.",
  },
  {
    name: "jwt",
    summary: "decode a JSON Web Token and read its claims",
    kind: "passive",
    noise: 0,
    example: "curl -s https://agents.ravensgate.example/app.js | grep -o 'eyJ[^\"]*' | jwt decode -",
    why: "A token is a pass. Its claims say who it lets in, to what, and for how long, and anyone holding it can read them.",
  },
  ...(
    [
      ["cat", "print files"],
      ["ls", "list files"],
      ["grep", "find matching lines"],
      ["sort", "sort lines (-u removes duplicates)"],
      ["uniq", "collapse repeated lines"],
      ["wc", "count lines, words, bytes"],
      ["head", "first lines of input"],
      ["tail", "last lines of input"],
      ["cut", "pick fields from each line"],
      ["tee", "copy input to a file and the screen"],
      ["base64", "encode, or decode with -d"],
      ["echo", "print text"],
      ["rm", "remove a file you made"],
      ["clear", "clear the screen"],
      ["history", "commands you've run"],
      ["help", "this list"],
      ["man", "how to use a tool"],
      ["bash", "run a script (also sh, ./script.sh)"],
      ["sleep", "wait; sleep 1d moves the world on a day"],
    ] as const
  ).map(
    ([name, summary]): ToolCard => ({
      name,
      summary,
      kind: "utility",
      noise: 0,
      example: name,
      why: "",
      basic: true,
    })
  ),
];

export function toolCard(name: string): ToolCard | undefined {
  return TOOL_CATALOG.find((t) => t.name === name);
}
