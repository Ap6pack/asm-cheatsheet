package main

import "strings"

// Spec describes the simulated internet and the player's home directory. The
// website builds it from a world and level (website/src/lib/game/linux/spec.ts)
// and hands it over when a level starts, so the image itself knows no world.
type Spec struct {
	Roots []string `json:"roots"`
	Hosts []Host   `json:"hosts"`
	// Apex holds the root domains' own records.
	Apex map[string]Apex `json:"apex"`
	// Passive is what passive-DNS datasets know, per root domain.
	Passive map[string][]string `json:"passive"`
	// CT is every certificate transparency entry, newest first, as crt.sh returns them.
	CT    []map[string]any  `json:"ct"`
	Files map[string]string `json:"files"`
	// ReadOnly names the case files the player can't change.
	ReadOnly []string `json:"readOnly"`
	// Tools is the text `help` prints.
	Help string `json:"help"`
	// Target fills $TARGET.
	Target string `json:"target"`
}

type Apex struct {
	A, MX, TXT, NS []string
	DMARC          string
}

type Host struct {
	Name   string          `json:"name"`
	NX     bool            `json:"nx"`
	CNAME  string          `json:"cname"`
	Addrs  []string        `json:"addrs"`
	Vendor string          `json:"vendor"`
	Ports  []Port          `json:"ports"`
	HTTP   *HTTP           `json:"http"`
	Paths  map[string]Page `json:"paths"`
}

type Port struct {
	Port    int    `json:"port"`
	Service string `json:"service"`
	TLS     bool   `json:"tls"`
	Version string `json:"version"`
}

type HTTP struct {
	Status int      `json:"status"`
	Title  string   `json:"title"`
	Server string   `json:"server"`
	Tech   []string `json:"tech"`
	Body   string   `json:"body"`
}

type Page struct {
	Status      int    `json:"status"`
	Body        string `json:"body"`
	ContentType string `json:"contentType"`
	Location    string `json:"location"`
}

func (s *Spec) host(name string) *Host {
	name = strings.TrimSuffix(strings.ToLower(name), ".")
	for i := range s.Hosts {
		if s.Hosts[i].Name == name {
			return &s.Hosts[i]
		}
	}
	return nil
}

func (s *Spec) hostByIP(ip string) *Host {
	for i := range s.Hosts {
		for _, a := range s.Hosts[i].Addrs {
			if a == ip {
				return &s.Hosts[i]
			}
		}
	}
	return nil
}
