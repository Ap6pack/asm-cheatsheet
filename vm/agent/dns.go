package main

import (
	"encoding/binary"
	"io"
	"net"
	"strings"
)

// A small authoritative DNS server for the simulated internet. It answers for
// the world's domains and the few services the tools call, and NXDOMAIN for
// everything else.

const (
	typeA, typeNS, typeCNAME, typeSOA, typeMX, typeTXT, typeANY = 1, 2, 5, 6, 15, 16, 255
	ttl                                                         = 300
)

var typeNames = map[uint16]string{1: "A", 2: "NS", 5: "CNAME", 6: "SOA", 15: "MX", 16: "TXT", 28: "AAAA", 252: "AXFR", 255: "ANY"}

// services are the real-world APIs the tools use, answered by http.go.
var services = map[string]string{"api.hackertarget.com": serviceIP, "crt.sh": serviceIP}

type record struct {
	name string
	typ  uint16
	data []byte
}

func encodeName(name string) []byte {
	var b []byte
	for _, label := range strings.Split(strings.TrimSuffix(name, "."), ".") {
		if label == "" {
			continue
		}
		if len(label) > 63 {
			label = label[:63]
		}
		b = append(b, byte(len(label)))
		b = append(b, label...)
	}
	return append(b, 0)
}

func aRecords(name string, ips []string) (out []record) {
	for _, ip := range ips {
		if v4 := net.ParseIP(ip).To4(); v4 != nil {
			out = append(out, record{name, typeA, v4})
		}
	}
	return
}

func txtRecord(name, value string) record {
	var data []byte
	for len(value) > 255 {
		data = append(append(data, 255), value[:255]...)
		value = value[255:]
	}
	return record{name, typeTXT, append(append(data, byte(len(value))), value...)}
}

func (s *Spec) rootOf(name string) string {
	for _, r := range s.Roots {
		if name == r || strings.HasSuffix(name, "."+r) {
			return r
		}
	}
	return ""
}

// lookup returns the answers, and whether the name exists.
func (s *Spec) lookup(name string, typ uint16) (answers []record, exists bool) {
	want := func(t uint16) bool { return typ == t || typ == typeANY }
	if ip, ok := services[name]; ok {
		if want(typeA) {
			answers = aRecords(name, []string{ip})
		}
		return answers, true
	}
	if apex, ok := s.Apex[name]; ok {
		if want(typeA) {
			answers = append(answers, aRecords(name, apex.A)...)
		}
		if want(typeNS) {
			for _, ns := range apex.NS {
				answers = append(answers, record{name, typeNS, encodeName(ns)})
			}
		}
		if want(typeMX) {
			for _, mx := range apex.MX {
				pref, target := uint16(10), mx
				if f := strings.Fields(mx); len(f) == 2 {
					pref, target = uint16(atoi(f[0])), f[1]
				}
				answers = append(answers, record{name, typeMX, append(binary.BigEndian.AppendUint16(nil, pref), encodeName(target)...)})
			}
		}
		if want(typeTXT) {
			for _, t := range apex.TXT {
				answers = append(answers, txtRecord(name, t))
			}
		}
		return answers, true
	}
	if apex, ok := s.Apex[strings.TrimPrefix(name, "_dmarc.")]; ok && apex.DMARC != "" {
		if want(typeTXT) {
			answers = append(answers, txtRecord(name, apex.DMARC))
		}
		return answers, true
	}
	if h := s.host(name); h != nil && !h.NX {
		if h.CNAME != "" {
			answers = append(answers, record{name, typeCNAME, encodeName(h.CNAME)})
			if typ == typeA {
				answers = append(answers, aRecords(h.CNAME, h.Addrs)...)
			}
		} else if want(typeA) {
			answers = aRecords(name, h.Addrs)
		}
		return answers, true
	}
	// The vendor names our CNAMEs point at resolve too.
	for _, h := range s.Hosts {
		if h.CNAME != "" && h.CNAME == name {
			if want(typeA) {
				answers = aRecords(name, h.Addrs)
			}
			return answers, true
		}
	}
	return nil, false
}

func (n *netsim) answer(q []byte, tool func() string, udp bool) []byte {
	if len(q) < 17 || q[2]&0x80 != 0 {
		return nil
	}
	var labels []string
	i := 12
	for i < len(q) && q[i] != 0 {
		l := int(q[i])
		if l > 63 || i+1+l >= len(q) {
			return nil
		}
		labels = append(labels, string(q[i+1:i+1+l]))
		i += 1 + l
	}
	if i+5 > len(q) {
		return nil
	}
	question := q[12 : i+5]
	typ := binary.BigEndian.Uint16(q[i+1:])
	name := strings.ToLower(strings.Join(labels, "."))

	spec := n.current()
	answers, exists := spec.lookup(name, typ)
	rcode := byte(0)
	if !exists {
		rcode = 3
	}

	root := spec.rootOf(name)
	if root != "" {
		host := spec.host(name)
		switch t := tool(); t {
		case "dig", "dnsx", "host", "nslookup", "delv":
			if host != nil {
				n.rec.add(Event{Type: "resolve", Host: host.Name})
			}
			if t != "dnsx" {
				n.rec.add(Event{Type: "record", Name: name, RType: typeNames[typ]})
			}
		case "nmap":
			if host != nil && !host.NX {
				if host.Vendor != "" {
					// The scope guard: a scan of a vendor's server stops here.
					n.scopeBlock(host)
					answers, rcode = nil, 5
				} else {
					n.rec.add(Event{Type: "scan", Host: host.Name})
				}
			}
		}
	}

	out := make([]byte, 12, 512)
	copy(out, q[:2])
	out[2] = 0x80 | q[2]&0x01
	out[3] = 0x80 | rcode
	binary.BigEndian.PutUint16(out[4:], 1)
	out = append(out, question...)
	put := func(r record) {
		out = append(out, encodeName(r.name)...)
		out = binary.BigEndian.AppendUint16(out, r.typ)
		out = binary.BigEndian.AppendUint16(out, 1)
		out = binary.BigEndian.AppendUint32(out, ttl)
		out = binary.BigEndian.AppendUint16(out, uint16(len(r.data)))
		out = append(out, r.data...)
	}
	for _, r := range answers {
		put(r)
	}
	binary.BigEndian.PutUint16(out[6:], uint16(len(answers)))
	if len(answers) == 0 && root != "" && rcode != 5 {
		ns := "ns1." + root
		if a := spec.Apex[root].NS; len(a) > 0 {
			ns = a[0]
		}
		soa := append(encodeName(ns), encodeName("hostmaster."+root)...)
		for _, v := range []uint32{2026120701, 7200, 900, 1209600, 900} {
			soa = binary.BigEndian.AppendUint32(soa, v)
		}
		put(record{root, typeSOA, soa})
		binary.BigEndian.PutUint16(out[8:], 1)
	}
	if udp && len(out) > 1232 {
		out = out[:12+len(question)]
		out[2] |= 0x02
		clear(out[6:10])
	}
	return out
}

func (n *netsim) serveDNS(ip string) error {
	pc, err := net.ListenPacket("udp4", ip+":53")
	if err != nil {
		return err
	}
	ln, err := net.Listen("tcp4", ip+":53")
	if err != nil {
		return err
	}
	go func() {
		for {
			buf := make([]byte, 1500)
			c, addr, err := pc.ReadFrom(buf)
			if err != nil {
				return
			}
			go func() {
				port := addr.(*net.UDPAddr).Port
				if r := n.answer(buf[:c], func() string { return clientTool("udp", port) }, true); r != nil {
					pc.WriteTo(r, addr)
				}
			}()
		}
	}()
	go func() {
		for {
			c, err := ln.Accept()
			if err != nil {
				return
			}
			go func() {
				defer c.Close()
				for {
					var l [2]byte
					if _, err := io.ReadFull(c, l[:]); err != nil {
						return
					}
					q := make([]byte, binary.BigEndian.Uint16(l[:]))
					if _, err := io.ReadFull(c, q); err != nil {
						return
					}
					port := c.RemoteAddr().(*net.TCPAddr).Port
					r := n.answer(q, func() string { return clientTool("tcp", port) }, false)
					if r == nil {
						return
					}
					c.Write(append(binary.BigEndian.AppendUint16(nil, uint16(len(r))), r...))
				}
			}()
		}
	}()
	return nil
}
