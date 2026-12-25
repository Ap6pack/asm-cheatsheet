/** Common jobs on the Commands page, each with the few commands to start with. */
export interface CommandTask {
  id: string;
  title: string;
  /** Other words people might search for */
  keywords: string;
  summary: string;
  /** What to know before running these: who they touch, and permission */
  caution: string;
  steps: { label: string; text: string; code: string }[];
  result: string;
  next: string;
  /** The cheatsheet category with the rest of the commands */
  category: string;
}

/** Every command here must also be in content/resources/command_cheatsheet.md. */
export const COMMAND_TASKS: CommandTask[] = [
  {
    id: "subdomains",
    title: "Find subdomains",
    keywords: "domains hosts servers assets names discover recon",
    summary: "Lists the names a company uses under its main domain, such as shop.example.com.",
    caution: "These look in public sources, not on the company's own servers. Check your scope before testing what you find.",
    steps: [
      { label: "Start here", text: "Search many public sources and save the names", code: "subfinder -d example.com -o subdomains.txt" },
      {
        label: "Then",
        text: "Look for more names in public certificate records",
        code: `curl -s "https://crt.sh/?q=%.example.com&output=json" | jq -r '.[].name_value' | sort -u`,
      },
      { label: "To dig deeper", text: "Run a slower, more thorough search", code: "amass enum -d example.com" },
    ],
    result: "a list of names. Some will be old and no longer work, so check which are live next.",
    next: "live",
    category: "Subdomain Discovery",
  },
  {
    id: "live",
    title: "See which sites are live",
    keywords: "websites web servers alive online up running hosts probe http https",
    summary: "Checks which names on your list have a website that answers.",
    caution: "This sends requests to each site. Only check systems you own or have written permission to test.",
    steps: [
      { label: "Start here", text: "Check every name in your list", code: "httpx -l subdomains.txt" },
      { label: "Then", text: "Add each site's status code and page title", code: "httpx -l subdomains.txt -status-code -title" },
      { label: "To keep the list", text: "Save the live sites to a file", code: "httpx -l subdomains.txt -o live_hosts.txt" },
    ],
    result: "the web address of each site that answered.",
    next: "ports",
    category: "Web Service Discovery",
  },
  {
    id: "ports",
    title: "Check for open ports",
    keywords: "scan scanning services listening exposed nmap",
    summary: "Shows which services a server is offering to the internet.",
    caution: "Only scan systems you own or have written permission to test.",
    steps: [
      { label: "Start here", text: "Scan the 1,000 most common ports", code: "nmap --top-ports 1000 target.com" },
      { label: "Then", text: "Find out what's running on the open ports", code: "nmap -sV target.com" },
      {
        label: "For lots of addresses",
        text: "Check a whole range for common web ports",
        code: "masscan -p80,443,8080,8443 192.168.1.0/24 --rate=1000",
      },
    ],
    result: "a list of open ports and, from the second command, the software behind each one.",
    next: "screenshots",
    category: "Port Scanning",
  },
  {
    id: "screenshots",
    title: "Take screenshots",
    keywords: "pictures images screens capture websites pages visual look",
    summary: "Photographs every site on your list, so you can spot login pages and forgotten sites quickly.",
    caution: "This opens each site in a browser. Only visit systems you own or have written permission to test.",
    steps: [
      { label: "Start here", text: "Photograph every web address in a file", code: "gowitness scan file -f urls.txt --write-db" },
      { label: "Then", text: "Browse the pictures on your own computer", code: "gowitness report server" },
      { label: "For one site", text: "Photograph a single page", code: "gowitness scan single -u https://example.com" },
    ],
    result: "a gallery of pages to look through. Start with anything that asks for a password.",
    next: "cloud",
    category: "Screenshots",
  },
  {
    id: "cloud",
    title: "Find cloud storage",
    keywords: "buckets s3 aws azure gcp google files exposed public open",
    summary: "Looks for a company's online file storage and checks whether strangers can see inside.",
    caution:
      "Names are guesses, so a match may belong to someone else. Confirm who owns it, and have written permission, before you look inside.",
    steps: [
      { label: "Start here", text: "Guess storage names from the company's name", code: "python3 cloud_enum.py -k example" },
      {
        label: "Then",
        text: "See whether anyone can list what's in an Amazon bucket",
        code: "aws s3 ls s3://example-bucket --no-sign-request",
      },
      {
        label: "Without the AWS tool",
        text: "Check whether a bucket exists",
        code: "curl -I https://example-bucket.s3.amazonaws.com/",
      },
    ],
    result: "names that exist. If the second command lists files, the bucket is open to everyone.",
    next: "owner",
    category: "Cloud Asset Discovery",
  },
  {
    id: "owner",
    title: "Look up who owns a domain",
    keywords: "whois owner registered registrar registration ip address company belongs",
    summary: "Shows who registered a domain, or which organisation an address belongs to.",
    caution: "These look up public records and don't touch the company's own servers.",
    steps: [
      { label: "Start here", text: "Look up a domain", code: "whois example.com" },
      { label: "Then", text: "Look up an IP address in North America", code: "whois -h whois.arin.net 8.8.8.8" },
    ],
    result: "the registrar, key dates and name servers. The owner's own details are often hidden.",
    next: "subdomains",
    category: "OSINT and Information Gathering",
  },
];

const FILLER = new Set(
  "a all an and are can check do find for get how i in is it look my of on see show the to up what which who with".split(" ")
);

/** Tasks that match every meaningful word of a search. */
export function findTasks<T extends Pick<CommandTask, "title" | "keywords">>(tasks: T[], search: string): T[] {
  const words = (text: string) => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const wanted = words(search).filter((w) => w.length > 1 && !FILLER.has(w));
  if (wanted.length === 0) return [];
  return tasks.filter((task) => {
    const known = words(`${task.title} ${task.keywords}`);
    return wanted.every((w) => known.some((k) => k.startsWith(w)));
  });
}
