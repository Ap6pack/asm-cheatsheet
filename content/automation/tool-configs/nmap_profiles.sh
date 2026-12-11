#!/usr/bin/env bash
# Nmap scan profiles for external attack surface work.
#
# Usage:
#   source nmap_profiles.sh
#   nmap_top_ports live_ips.txt results/top_ports
#
# Each function takes a file of targets (one host, IP or CIDR per line) and an
# output prefix, and writes nmap's normal, XML and grepable output (-oA).
# Extra arguments are passed through to nmap.
#
# Only scan hosts you own or are explicitly authorized to test. SYN (-sS) and
# UDP (-sU) scans need root; without it nmap falls back to a TCP connect scan.
# Profiles that only use the "safe" NSE category avoid intrusive checks;
# nothing here runs the "exploit", "brute", "dos" or "intrusive" categories.

# Shared defaults: only report open ports, explain why, and give up on hosts
# that stall rather than holding the whole run.
_nmap_profile() {
    local targets=${1:?target file required} out=${2:?output prefix required}
    shift 2
    nmap -iL "$targets" -oA "$out" --open --reason \
        --max-retries 2 --host-timeout 30m "$@"
}

# Which hosts answer at all. No port scan.
nmap_host_discovery() {
    _nmap_profile "$1" "$2" -sn -PE -PS22,80,443,3389,8080 -PA80,443 "${@:3}"
}

# The everyday profile: top 1000 TCP ports with service versions.
nmap_top_ports() {
    _nmap_profile "$1" "$2" -sV --top-ports 1000 -T3 "${@:3}"
}

# Every TCP port, rate-capped. Slow; use on small, known-in-scope ranges.
nmap_full_tcp() {
    _nmap_profile "$1" "$2" -sV -p- -T3 --min-rate 100 --max-rate 500 "${@:3}"
}

# Web services on common and alternate ports, with titles and certificates.
nmap_web() {
    _nmap_profile "$1" "$2" -sV \
        -p 80,443,3000,5000,8000,8080,8443,8888,9000,9443 \
        --script http-title,http-headers,http-methods,ssl-cert "${@:3}"
}

# TLS configuration: certificates and accepted protocol versions and ciphers.
nmap_tls() {
    _nmap_profile "$1" "$2" \
        -p 443,465,636,993,995,8443 \
        --script ssl-cert,ssl-enum-ciphers "${@:3}"
}

# Databases and caches that should almost never face the internet.
nmap_databases() {
    _nmap_profile "$1" "$2" -sV \
        -p 1433,1521,3306,5432,6379,9200,9300,11211,27017 "${@:3}"
}

# Remote administration: SSH, Telnet, RDP, VNC and WinRM.
nmap_remote_access() {
    _nmap_profile "$1" "$2" -sV \
        -p 22,23,3389,5900,5985,5986 \
        --script ssh2-enum-algos,rdp-enum-encryption "${@:3}"
}

# Mail: SMTP submission and relay, POP3 and IMAP.
nmap_mail() {
    _nmap_profile "$1" "$2" -sV \
        -p 25,110,143,465,587,993,995 \
        --script smtp-commands,ssl-cert "${@:3}"
}

# The 50 most common UDP ports (DNS, SNMP, NTP, IKE...). Needs root; slow.
nmap_udp_common() {
    _nmap_profile "$1" "$2" -sU -sV --top-ports 50 --max-retries 1 "${@:3}"
}

# Default scripts restricted to the "safe" category for extra context.
nmap_safe_scripts() {
    _nmap_profile "$1" "$2" -sV --top-ports 1000 --script "default and safe" "${@:3}"
}
