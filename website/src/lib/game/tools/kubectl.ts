import { fail, type CommandHandler, type CommandResult } from "../shell/types";
import type { WorldCluster } from "../types";
import { findHost, isUnderRoot, normaliseHostInput, scopeText, stableBetween } from "../world";

/**
 * World 13's first tool: kubectl, pointed at a cluster's API server with no
 * credentials. The simulation answers as Kubernetes would for the user
 * system:anonymous: /version always, everything else only on a cluster
 * whose `anonymous` is "admin". The clusters are in `world.clusters`.
 */

const CLIENT = "v1.30.2";
const RESOURCES: Record<string, "namespaces" | "pods" | "secrets"> = {
  ns: "namespaces", namespace: "namespaces", namespaces: "namespaces",
  po: "pods", pod: "pods", pods: "pods",
  secret: "secrets", secrets: "secrets",
};
const OTHER = new Set(["svc", "service", "services", "deploy", "deployment", "deployments", "nodes", "node", "no", "cm", "configmap", "configmaps", "sa", "serviceaccount", "serviceaccounts", "ing", "ingress", "ingresses"]);
const NO_SERVER = "The connection to the server localhost:8080 was refused - did you specify the right host or port?";

const b64 = (s: string) => btoa(s);
const age = (seed: string) => `${stableBetween(seed, 3, 120)}d`;

function table(rows: string[][]): string[] {
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
  return rows.map((r) => r.map((c, i) => (i === r.length - 1 ? c : c.padEnd(widths[i] + 3))).join("").trimEnd());
}

function forbidden(resource: string, verb: "list" | "get", namespace: string | null): CommandResult {
  const scope = namespace === null ? "at the cluster scope" : `in the namespace "${namespace}"`;
  return fail(`Error from server (Forbidden): ${resource} is forbidden: User "system:anonymous" cannot ${verb} resource "${resource}" in API group "" ${scope}`, 1);
}

export const kubectl: CommandHandler = (args, ctx) => {
  let server: string | undefined;
  let insecure = false;
  let namespace = "default";
  let allNamespaces = false;
  let output: string | undefined;
  const words: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const eq = a.startsWith("--") && a.includes("=") ? a.indexOf("=") : -1;
    const flag = eq > 0 ? a.slice(0, eq) : a;
    const value = () => (eq > 0 ? a.slice(eq + 1) : args[++i]);
    if (flag === "-s" || flag === "--server") server = value();
    else if (flag === "--insecure-skip-tls-verify") insecure = eq > 0 ? a.slice(eq + 1) !== "false" : true;
    else if (flag === "-n" || flag === "--namespace") namespace = value() ?? "default";
    else if (flag === "-A" || flag === "--all-namespaces") allNamespaces = true;
    else if (flag === "-o" || flag === "--output") output = value();
    else if (a.startsWith("-o") && a.length > 2) output = a.slice(a[2] === "=" ? 3 : 2);
    else if (flag === "--token" || flag === "--username" || flag === "--password" || flag === "--kubeconfig" || flag === "--context") {
      value();
      return fail("sim: you have no credentials for Saltmere's clusters. Every request here is anonymous, as an attacker's would be.", 1, "info");
    } else if (flag === "-h" || flag === "--help") {
      return fail([
        "kubectl controls the Kubernetes cluster manager.",
        "",
        "Simulated here (always with --server https://HOST:6443 --insecure-skip-tls-verify):",
        "  kubectl version                         Client and server versions",
        "  kubectl get namespaces                  List namespaces",
        "  kubectl get pods [-n NS | -A]           List pods",
        "  kubectl get secrets [-n NS | -A]        List secrets",
        "  kubectl get secret NAME -n NS -o yaml   Show one secret (-o json, -o jsonpath='{.data.KEY}')",
      ], 0, "info");
    } else if (a.startsWith("-")) return fail(`error: unknown flag: ${flag}\nSee 'kubectl --help' for usage.`, 1);
    else words.push(a);
  }
  const [verb, kind, name] = words;
  if (!verb) return fail(["kubectl controls the Kubernetes cluster manager.", "", "Try: kubectl version --server https://HOST:6443 --insecure-skip-tls-verify"], 1, "info");
  if (verb !== "version" && verb !== "get") {
    return fail(`sim: only "kubectl version" and "kubectl get" are simulated. Changing anything in someone's cluster is outside an attack surface review.`, 1, "info");
  }

  // Which cluster?
  if (!server) {
    return verb === "version" ? { stdout: [`Client Version: ${CLIENT}`, "Kustomize Version: v5.0.4-0.20230601165947-6ce0bf390ce3"], stderr: [{ text: NO_SERVER, kind: "err" }], exitCode: 1 } : fail(NO_SERVER, 1);
  }
  const m = /^(?:https?:\/\/)?([^/:]+)(?::(\d+))?\/?$/.exec(server);
  if (!m) return fail(`error: couldn't parse server URL "${server}"`, 1);
  const hostname = normaliseHostInput(m[1]);
  const port = Number(m[2] ?? (server.startsWith("http://") ? 80 : 443));
  if (!isUnderRoot(ctx.world, hostname)) return fail(`sim: this simulated internet only contains ${scopeText(ctx.world)}.`, 1, "info");
  const host = findHost(ctx.world, hostname);
  if (!host || host.dns.nxdomain || (!host.dns.a && !host.dns.cname)) {
    return fail(`Unable to connect to the server: dial tcp: lookup ${hostname}: no such host`, 1);
  }
  const cluster: WorldCluster | undefined = ctx.world.clusters?.find((c) => c.host === hostname);
  if (!cluster || cluster.port !== port) {
    return fail(`The connection to the server ${hostname}:${port} was refused - did you specify the right host or port?`, 1);
  }
  ctx.events.push({ type: "probe", host: hostname });
  if (server.startsWith("http://")) return fail(`Error from server (BadRequest): the server rejected our request for an unknown reason`, 1);
  if (!insecure) return fail("Unable to connect to the server: tls: failed to verify certificate: x509: certificate signed by unknown authority", 1);

  if (verb === "version") {
    ctx.events.push({ type: "cluster", host: hostname, resource: "version" });
    return { stdout: [`Client Version: ${CLIENT}`, "Kustomize Version: v5.0.4-0.20230601165947-6ce0bf390ce3", `Server Version: ${cluster.version}`], stderr: [], exitCode: 0 };
  }

  if (!kind) return fail(["You must specify the type of resource to get. Use \"kubectl api-resources\" for a complete list of supported resources.", "", "error: Required resource not specified."], 1);
  const resource = RESOURCES[kind];
  const admin = cluster.anonymous === "admin";
  const nsScope = resource === "namespaces" || allNamespaces ? null : namespace;
  if (!resource) {
    if (!OTHER.has(kind)) return fail(`error: the server doesn't have a resource type "${kind}"`, 1);
    ctx.events.push({ type: "cluster", host: hostname });
    if (!admin) return forbidden(kind.endsWith("s") ? kind : `${kind}s`, "list", nsScope);
    return { stdout: [], stderr: [{ text: `sim: only namespaces, pods and secrets are simulated.`, kind: "info" }], exitCode: 0 };
  }
  if (!admin) {
    ctx.events.push({ type: "cluster", host: hostname });
    return forbidden(resource, name ? "get" : "list", nsScope);
  }

  if (resource === "namespaces") {
    ctx.events.push({ type: "cluster", host: hostname, resource: "namespaces" });
    return { stdout: table([["NAME", "STATUS", "AGE"], ...cluster.namespaces.map((n) => [n, "Active", age(n)])]), stderr: [], exitCode: 0 };
  }

  if (resource === "pods") {
    ctx.events.push({ type: "cluster", host: hostname, resource: "pods" });
    const pods = cluster.pods.filter((p) => allNamespaces || p.namespace === namespace).filter((p) => !name || p.name === name);
    if (name && !pods.length) return fail(`Error from server (NotFound): pods "${name}" not found`, 1);
    if (!pods.length) return { stdout: [], stderr: [{ text: `No resources found in ${namespace} namespace.`, kind: "err" }], exitCode: 0 };
    if (output === "yaml" || output === "json") return fail("sim: pods print as a table here. Try -o wide to see each pod's image.", 1, "info");
    if (output === "wide") {
      // Images are what an attacker wants from a pod list; -o wide is the usual way to see them.
      const head = [...(allNamespaces ? ["NAMESPACE"] : []), "NAME", "READY", "STATUS", "RESTARTS", "AGE", "IMAGE"];
      return { stdout: table([head, ...pods.map((p) => [...(allNamespaces ? [p.namespace] : []), p.name, p.status === "Running" ? "1/1" : "0/1", p.status, "0", age(p.name), p.image])]), stderr: [], exitCode: 0 };
    }
    const head = [...(allNamespaces ? ["NAMESPACE"] : []), "NAME", "READY", "STATUS", "RESTARTS", "AGE"];
    return { stdout: table([head, ...pods.map((p) => [...(allNamespaces ? [p.namespace] : []), p.name, p.status === "Running" ? "1/1" : "0/1", p.status, "0", age(p.name)])]), stderr: [], exitCode: 0 };
  }

  // Secrets.
  if (!name) {
    ctx.events.push({ type: "cluster", host: hostname, resource: "secrets" });
    const list = cluster.secrets.filter((s) => allNamespaces || s.namespace === namespace);
    if (!list.length) return { stdout: [], stderr: [{ text: `No resources found in ${namespace} namespace.`, kind: "err" }], exitCode: 0 };
    const head = [...(allNamespaces ? ["NAMESPACE"] : []), "NAME", "TYPE", "DATA", "AGE"];
    return { stdout: table([head, ...list.map((s) => [...(allNamespaces ? [s.namespace] : []), s.name, s.type ?? "Opaque", String(Object.keys(s.data).length), age(s.name)])]), stderr: [], exitCode: 0 };
  }
  const secret = cluster.secrets.find((s) => s.name === name && s.namespace === namespace);
  if (!secret) {
    ctx.events.push({ type: "cluster", host: hostname });
    return fail(`Error from server (NotFound): secrets "${name}" not found`, 1);
  }
  ctx.events.push({ type: "cluster", host: hostname, resource: `secret/${secret.namespace}/${secret.name}` });
  const keys = Object.keys(secret.data).sort();
  if (output === "yaml") {
    return {
      stdout: ["apiVersion: v1", "data:", ...keys.map((k) => `  ${k}: ${b64(secret.data[k])}`), "kind: Secret", "metadata:", `  name: ${secret.name}`, `  namespace: ${secret.namespace}`, `type: ${secret.type ?? "Opaque"}`],
      stderr: [],
      exitCode: 0,
    };
  }
  if (output === "json") {
    const body = { apiVersion: "v1", data: Object.fromEntries(keys.map((k) => [k, b64(secret.data[k])])), kind: "Secret", metadata: { name: secret.name, namespace: secret.namespace }, type: secret.type ?? "Opaque" };
    return { stdout: JSON.stringify(body, null, 4).split("\n"), stderr: [], exitCode: 0 };
  }
  if (output?.startsWith("jsonpath=")) {
    const path = output.slice(9).replace(/^'|'$/g, "");
    const jm = /^\{\.data\.([\w.-]+)\}$/.exec(path) ?? /^\{\.data\["([\w.-]+)"\]\}$/.exec(path);
    if (!jm) return fail("sim: only jsonpath='{.data.KEY}' is simulated.", 1, "info");
    const v = secret.data[jm[1]];
    return { stdout: v === undefined ? [] : [b64(v)], stderr: [], exitCode: 0 };
  }
  if (output) return fail(`error: unable to match a printer suitable for the output format "${output}", allowed formats are: json,jsonpath,wide,yaml`, 1);
  return { stdout: table([["NAME", "TYPE", "DATA", "AGE"], [secret.name, secret.type ?? "Opaque", String(keys.length), age(secret.name)]]), stderr: [], exitCode: 0 };
};
