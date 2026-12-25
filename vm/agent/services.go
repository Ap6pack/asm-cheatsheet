package main

import (
	"bufio"
	"crypto/ecdsa"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/json"
	"fmt"
	"html"
	"math/big"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// The world's servers: web pages, SSH and PostgreSQL banners, and the two
// public APIs passive recon relies on.

type certs struct {
	mu    sync.Mutex
	ca    tls.Certificate
	key   *ecdsa.PrivateKey
	cache map[string]*tls.Certificate
}

func (c *certs) forName(name string) (*tls.Certificate, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if cert := c.cache[name]; cert != nil {
		return cert, nil
	}
	now := time.Now()
	serial, _ := rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 120))
	tmpl := &x509.Certificate{
		SerialNumber: serial,
		Subject:      pkix.Name{CommonName: name},
		DNSNames:     []string{name},
		NotBefore:    now.AddDate(0, 0, -30),
		NotAfter:     now.AddDate(0, 0, 60),
		KeyUsage:     x509.KeyUsageDigitalSignature,
		ExtKeyUsage:  []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
	}
	der, err := x509.CreateCertificate(rand.Reader, tmpl, c.ca.Leaf, c.key.Public(), c.ca.PrivateKey)
	if err != nil {
		return nil, err
	}
	cert := &tls.Certificate{Certificate: [][]byte{der, c.ca.Certificate[0]}, PrivateKey: c.key}
	c.cache[name] = cert
	return cert, nil
}

func (c *certs) config(fallback string) *tls.Config {
	// X25519 alone is much the fastest key exchange on an emulated processor.
	return &tls.Config{CurvePreferences: []tls.CurveID{tls.X25519}, GetCertificate: func(h *tls.ClientHelloInfo) (*tls.Certificate, error) {
		if h.ServerName != "" {
			return c.forName(strings.ToLower(h.ServerName))
		}
		return c.forName(fallback)
	}}
}

// serveHost opens a host's ports. The listeners close when the level changes.
func (n *netsim) serveHost(h *Host) (open []net.Listener, err error) {
	for _, p := range h.Ports {
		for _, ip := range h.Addrs {
			ln, e := net.Listen("tcp4", net.JoinHostPort(ip, strconv.Itoa(p.Port)))
			if e != nil {
				err = e
				continue
			}
			open = append(open, ln)
			go n.accept(ln, h, p)
		}
	}
	return open, err
}

func (n *netsim) accept(ln net.Listener, h *Host, p Port) {
	switch {
	case p.Service == "ssh":
		each(ln, func(c net.Conn) { n.seen(c, h); n.ssh(c, p) })
	case p.Service == "postgresql":
		each(ln, func(c net.Conn) { n.seen(c, h); postgres(c) })
	case h.HTTP == nil:
		each(ln, func(c net.Conn) { n.seen(c, h) })
	default:
		var l net.Listener = &watched{ln, func(c net.Conn) { n.seen(c, h) }}
		if p.TLS {
			l = tls.NewListener(l, n.certs.config(h.Name))
		}
		srv := &http.Server{Handler: n.site(h), ErrorLog: quiet, ReadHeaderTimeout: 20 * time.Second}
		srv.Serve(l)
	}
}

type watched struct {
	net.Listener
	seen func(net.Conn)
}

func (w *watched) Accept() (net.Conn, error) {
	c, err := w.Listener.Accept()
	if err == nil {
		w.seen(c)
	}
	return c, err
}

func each(ln net.Listener, f func(net.Conn)) {
	for {
		c, err := ln.Accept()
		if err != nil {
			return
		}
		go func() { defer c.Close(); f(c) }()
	}
}

// seen reports a port scan. Scans by name are caught at the DNS lookup; this
// catches scans by address. The client is looked up before it can hang up.
func (n *netsim) seen(c net.Conn, h *Host) {
	if clientTool("tcp", c.RemoteAddr().(*net.TCPAddr).Port) != "nmap" {
		return
	}
	if h.Vendor != "" {
		n.scopeBlock(h)
	} else {
		n.rec.add(Event{Type: "scan", Host: h.Name})
	}
}

// "OpenSSH 8.2p1 Ubuntu 4ubuntu0.11 (Ubuntu Linux; protocol 2.0)" → the banner such a server sends.
func (n *netsim) ssh(c net.Conn, p Port) {
	v, _, _ := strings.Cut(p.Version, " (")
	f := strings.Fields(v)
	banner := "OpenSSH_9.6p1"
	if len(f) >= 2 {
		banner = f[0] + "_" + f[1]
	}
	if len(f) >= 4 {
		banner += " " + f[2] + "-" + f[3]
	}
	fmt.Fprintf(c, "SSH-2.0-%s\r\n", banner)
	c.SetReadDeadline(time.Now().Add(10 * time.Second))
	bufio.NewReader(c).ReadString('\n')
}

// postgres turns every client away as a real server does before login.
func postgres(c net.Conn) {
	c.SetReadDeadline(time.Now().Add(15 * time.Second))
	buf := make([]byte, 1024)
	k, err := c.Read(buf)
	if err != nil || k < 8 {
		return
	}
	major, minor := int(buf[4])<<8|int(buf[5]), int(buf[6])<<8|int(buf[7])
	if major == 1234 && minor == 5679 {
		c.Write([]byte("N"))
		return
	}
	msg := fmt.Sprintf("unsupported frontend protocol %d.%d: server supports 3.0 to 3.0", major, minor)
	code, line := "0A000", "2174"
	if major == 3 {
		msg, code, line = "no pg_hba.conf entry for host, no encryption", "28000", "543"
	}
	body := "SFATAL\x00VFATAL\x00C" + code + "\x00M" + msg + "\x00Fpostmaster.c\x00L" + line + "\x00RProcessStartupPacket\x00\x00"
	l := len(body) + 4
	c.Write(append([]byte{'E', byte(l >> 24), byte(l >> 16), byte(l >> 8), byte(l)}, body...))
}

// site serves a host's web pages, with the headers and markup its technologies
// leave behind, which is what httpx reads to name them.
func (n *netsim) site(h *Host) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if clientTool("tcp", atoi(r.RemoteAddr[strings.LastIndex(r.RemoteAddr, ":")+1:])) != "nmap" {
			n.rec.add(Event{Type: "probe", Host: h.Name})
			if r.URL.Path != "/" {
				n.rec.add(Event{Type: "fetch", Host: h.Name, Path: r.URL.Path})
			}
		}
		head := w.Header()
		if h.HTTP.Server != "" {
			head.Set("Server", h.HTTP.Server)
		}
		markup := fingerprint(h.HTTP.Tech, head)
		page := Page{Status: h.HTTP.Status, Body: h.HTTP.Body, ContentType: "text/html; charset=utf-8"}
		if p, ok := h.Paths[r.URL.Path]; ok {
			page = p
			if page.ContentType == "" {
				page.ContentType = "text/plain"
			}
		} else if r.URL.Path != "/" {
			page.Status, page.Body = 404, "<html><head><title>404 Not Found</title></head><body><h1>Not Found</h1></body></html>\n"
		} else if page.Body == "" {
			t := html.EscapeString(h.HTTP.Title)
			page.Body = "<!doctype html>\n<html><head><title>" + t + "</title>\n" + markup.head + "</head>\n<body><h1>" + t + "</h1>\n" + markup.body + "</body></html>\n"
		}
		if page.Location != "" {
			head.Set("Location", page.Location)
		}
		if page.Status == 401 {
			head.Set("WWW-Authenticate", `Bearer realm="api"`)
		}
		head.Set("Content-Type", page.ContentType)
		head.Set("Content-Length", strconv.Itoa(len(page.Body)))
		w.WriteHeader(page.Status)
		if r.Method != http.MethodHead {
			w.Write([]byte(page.Body))
		}
	})
}

type markup struct{ head, body string }

func fingerprint(tech []string, h http.Header) (m markup) {
	for _, t := range tech {
		name, version, _ := strings.Cut(t, ":")
		switch name {
		case "Cloudflare":
			h.Set("CF-RAY", "8ee1f0a2bd6c9a3f-LHR")
			h.Set("CF-Cache-Status", "DYNAMIC")
		case "HSTS":
			h.Set("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
		case "Next.js":
			h.Set("X-Powered-By", "Next.js")
			m.body += `<div id="__next"></div><script id="__NEXT_DATA__" type="application/json">{"page":"/"}</script>` + "\n"
		case "Shopify":
			h.Set("X-ShopId", "59021")
			h.Set("X-Shopify-Stage", "production")
			m.head += `<link rel="stylesheet" href="https://cdn.shopify.com/s/files/1/0590/theme.css">` + "\n"
		case "React":
			m.body += `<div id="root" data-reactroot=""></div><script src="/static/js/react.production.min.js"></script>` + "\n"
		case "WordPress":
			h.Add("Link", `</wp-json/>; rel="https://api.w.org/"`)
			m.head += `<meta name="generator" content="WordPress ` + version + `">` + "\n" + `<link rel="stylesheet" href="/wp-content/themes/roast/style.css">` + "\n"
		case "PHP":
			h.Set("X-Powered-By", "PHP/"+version)
		case "Zendesk":
			h.Set("X-Zendesk-Origin-Server", "help-center")
			m.head += `<script src="https://static.zdassets.com/hc/assets/en-us.js"></script>` + "\n"
		case "Jenkins":
			h.Set("X-Jenkins", version)
			h.Set("X-Hudson", "1.395")
			m.head += `<link rel="stylesheet" href="/static/1a2b/jsbundles/styles.css">` + "\n"
		case "Express":
			h.Set("X-Powered-By", "Express")
		}
	}
	return m
}

// serveAPIs answers for crt.sh and HackerTarget, the public sources curl and
// subfinder ask. subfinder is configured to use HackerTarget only.
func (n *netsim) serveAPIs() error {
	mux := http.NewServeMux()
	mux.HandleFunc("api.hackertarget.com/hostsearch/", func(w http.ResponseWriter, r *http.Request) {
		spec := n.current()
		q := strings.ToLower(r.URL.Query().Get("q"))
		hosts := spec.Passive[q]
		if len(hosts) == 0 {
			fmt.Fprintln(w, "error check your search parameter")
			return
		}
		for _, name := range hosts {
			ip := ""
			if h := spec.host(name); h != nil && len(h.Addrs) > 0 && !h.NX {
				ip = h.Addrs[0]
			}
			fmt.Fprintf(w, "%s,%s\n", name, ip)
		}
		n.rec.add(Event{Type: "discover", Hosts: hosts, Via: "passive"})
	})
	mux.HandleFunc("crt.sh/", func(w http.ResponseWriter, r *http.Request) {
		spec := n.current()
		// Like crt.sh, forgive a bare % in the query (?q=%.example.com).
		raw := regexp.MustCompile(`%([^0-9a-fA-F]|.[^0-9a-fA-F]|.?$)`).ReplaceAllString(r.URL.RawQuery, "%25$1")
		query, _ := url.ParseQuery(raw)
		q := strings.ToLower(query.Get("q"))
		if q == "" {
			q = strings.ToLower(query.Get("Identity"))
		}
		like := regexp.QuoteMeta(q)
		like = strings.NewReplacer("%", ".*", "_", ".").Replace(like)
		re, err := regexp.Compile("^" + like + "$")
		found := []map[string]any{}
		names := map[string]bool{}
		var hosts []string
		for _, e := range spec.CT {
			list := strings.Split(fmt.Sprint(e["name_value"]), "\n")
			match := false
			for _, name := range list {
				match = match || (q != "" && err == nil && re.MatchString(name))
			}
			if !match {
				continue
			}
			found = append(found, e)
			for _, name := range list {
				if spec.host(name) != nil && !names[name] {
					names[name] = true
					hosts = append(hosts, name)
				}
			}
		}
		if len(hosts) > 0 {
			n.rec.add(Event{Type: "discover", Hosts: hosts, Via: "ct"})
		}
		if query.Get("output") == "json" {
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(found)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=UTF-8")
		fmt.Fprintf(w, "<!DOCTYPE html><html><head><title>crt.sh | %s</title></head><body><table>\n", html.EscapeString(q))
		for _, e := range found {
			fmt.Fprintf(w, "<tr><td>%v</td><td>%v</td><td>%v</td></tr>\n", e["id"], e["not_before"], html.EscapeString(fmt.Sprint(e["name_value"])))
		}
		fmt.Fprintln(w, "</table></body></html>")
	})
	plain, err := net.Listen("tcp4", serviceIP+":80")
	if err != nil {
		return err
	}
	secure, err := net.Listen("tcp4", serviceIP+":443")
	if err != nil {
		return err
	}
	srv := &http.Server{Handler: mux, ErrorLog: quiet}
	go srv.Serve(plain)
	go srv.Serve(tls.NewListener(secure, n.certs.config("crt.sh")))
	return nil
}
