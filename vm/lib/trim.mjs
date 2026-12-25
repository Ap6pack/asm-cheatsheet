// Cut the fingerprint databases down to common products. The programs are
// unchanged, but on an emulated processor loading 7,700 web technologies or
// 12,000 service patterns takes most of a minute, and few of them matter here.
//   trim.mjs go <wappalyzergo-dir> <cdncheck-dir>
//   trim.mjs nmap <nmap-data-dir>
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const [mode, a, b] = process.argv.slice(2);

const TECH = `Akamai|Amazon CloudFront|Amazon Web Services|Angular|AngularJS|Ansible AWX|Apache Airflow|Apache HTTP Server|Apache Tomcat|
ASP.NET|Atlassian Bitbucket|Atlassian Confluence|Atlassian Jira|Auth0|Azure|Bootstrap|Caddy|cdnjs|Cloudflare|CodeIgniter|Contentful|Craft CMS|
Debian|Discourse|Django|Docker|Drupal|Elasticsearch|Envoy|Express|F5 BigIP|Fastly|FastAPI|Firebase|Flask|FreeBSD|Gatsby|Ghost|Gitea|GitHub Pages|
GitLab|Google Analytics|Google Cloud|Google Font API|Google Tag Manager|Grafana|Gunicorn|HAProxy|Heroku|HSTS|HubSpot|IIS|Intercom|Java|Jenkins|
Jetty|Joomla|jQuery|jsDelivr|Keycloak|Kibana|Kong|Kubernetes|Laravel|LiteSpeed|Magento|MariaDB|Matomo Analytics|Microsoft ASP.NET|MinIO|MongoDB|
MySQL|Netlify|Next.js|Nginx|Node.js|Nuxt.js|Okta|OpenResty|OpenSSL|Outlook Web App|Pantheon|Perl|PHP|phpMyAdmin|Plesk|PostgreSQL|Prometheus|
Python|RabbitMQ|React|Redis|Ruby|Ruby on Rails|Salesforce|Sentry|SharePoint|Shopify|SonarQube|Splunk|Spring|Squarespace|Strapi|Stripe|Svelte|
Swagger UI|Symfony|Tailwind CSS|Traefik|TYPO3 CMS|Ubuntu|Varnish|Vercel|Vite|Vue.js|Webflow|Webpack|Windows Server|Wix|WooCommerce|WordPress|
WordPress.com|Yoast SEO|Zendesk|Amazon S3|Amazon ALB|Amazon ELB|Envoy|Express|Fly.io|Werkzeug`.replace(/\n/g, "").split("|");

if (mode === "go") {
  const file = join(a, "fingerprints_data.json");
  const data = JSON.parse(readFileSync(file, "utf8"));
  // Every technology any of the game's worlds uses, plus the common ones above.
  const worlds = join(dirname(fileURLToPath(import.meta.url)), "../../content/game/worlds");
  const queue = [...TECH];
  for (const f of readdirSync(worlds)) {
    for (const h of JSON.parse(readFileSync(join(worlds, f), "utf8")).hosts) queue.push(...(h.http?.tech ?? []).map((t) => t.split(":")[0]));
  }
  const keep = {};
  while (queue.length) {
    const name = queue.pop();
    const app = data.apps[name];
    if (!app || keep[name]) continue;
    keep[name] = app;
    queue.push(...(app.implies ?? []).map((i) => i.split("\\;")[0]));
  }
  writeFileSync(file, JSON.stringify({ apps: keep }));
  console.log(`  web technologies: ${Object.keys(data.apps).length} → ${Object.keys(keep).length}`);

  // CDN address ranges. The simulated internet uses none of them.
  const cdnFile = join(b, "sources_data.json");
  const cdn = JSON.parse(readFileSync(cdnFile, "utf8"));
  const cut = (v) => (Array.isArray(v) ? v.slice(0, 20) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).slice(0, 40).map(([k, x]) => [k, cut(x)])) : v);
  writeFileSync(cdnFile, JSON.stringify(cut(cdn)));
} else {
  const file = join(a, "nmap-service-probes");
  const services = /^(http|http-proxy|ssl|ssh|ftp|smtp|domain|postgresql|mysql|redis|mongodb|ms-sql-s|ms-wbt-server|vnc|rtsp|ldap|imap|pop3|elasticsearch|docker|kubernetes|amqp|mqtt|memcached|telnet|microsoft-ds)$/;
  const products = /p\/[^/]*(apache|nginx|werkzeug|jetty|cloudflare|node\.js|express|iis|lighttpd|jenkins|gunicorn|caddy|tomcat|python|openresty|haproxy|envoy|varnish|golang|amazon|grafana|kong|traefik|openssh|dropbear|postgres|mysql|mariadb|redis|mongodb|postfix|exim|sendmail|exchange|bind|dnsmasq|vsftpd|proftpd|pure-ftpd|microsoft|elasticsearch|docker|kubernetes|rabbitmq|mosquitto|memcached|dovecot|vnc|samba)/i;
  const probes = /^Probe TCP (NULL|GenericLines|GetRequest|HTTPOptions|RTSPRequest|DNSVersionBindReqTCP|SSLSessionReq|TLSSessionReq|SMBProgNeg|FourOhFourRequest|Help|redis-server|mongodb|ms-sql-s|LDAPSearchReq|TerminalServer|TerminalServerCookie|JavaRMI|Memcache) /;
  let on = true;
  let before = 0;
  let after = 0;
  const out = readFileSync(file, "latin1").split("\n").filter((line) => {
    if (line.startsWith("Probe ")) on = probes.test(line);
    if (line.startsWith("Exclude")) return true;
    if (line.startsWith("#")) return !!line.match(/copyright|licen[cs]e|nmap/i);
    if (!on) return false;
    if (line.startsWith("fallback ")) return line.slice(9).split(",").every((name) => probes.test(`Probe TCP ${name} `));
    const m = /^(match|softmatch) (\S+) /.exec(line);
    if (!m) return true;
    before++;
    const ok = services.test(m[2]) && (m[1] === "softmatch" || m[2] === "ssl" || products.test(line));
    if (ok) after++;
    return ok;
  });
  if (after < 500) throw new Error("nmap's probe file has changed format");
  writeFileSync(file, out.join("\n"), "latin1");
  console.log(`  nmap service patterns: ${before} → ${after}`);
  // -sV also runs every script tagged "version"; most are for rare protocols.
  const db = join(a, "scripts/script.db");
  const useful = /"(fingerprint-strings|http-server-header|https-redirect|docker-version)\.nse"/;
  writeFileSync(db, readFileSync(db, "utf8").split("\n").map((l) => (useful.test(l) ? l : l.replace(/, "version"|"version", /, "").replace(/"version",? ?/, ""))).join("\n"));
}
