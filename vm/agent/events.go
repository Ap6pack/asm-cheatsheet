package main

import (
	"bufio"
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

// Event mirrors the website's GameEvent: what a command did to the world.
type Event struct {
	Type  string   `json:"type"`
	Host  string   `json:"host,omitempty"`
	Hosts []string `json:"hosts,omitempty"`
	Via   string   `json:"via,omitempty"`
	File  string   `json:"file,omitempty"`
	Name  string   `json:"name,omitempty"`
	RType string   `json:"rtype,omitempty"`
	Path  string   `json:"path,omitempty"`
}

// recorder collects events until the shell shows its next prompt.
type recorder struct {
	mu     sync.Mutex
	seen   map[string]bool
	events []Event
}

// add reports whether the event is new since the last prompt.
func (r *recorder) add(e Event) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	key := fmt.Sprint(e)
	if r.seen[key] {
		return false
	}
	if r.seen == nil {
		r.seen = map[string]bool{}
	}
	r.seen[key] = true
	r.events = append(r.events, e)
	return true
}

func (r *recorder) take() []Event {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := r.events
	r.events, r.seen = nil, nil
	if out == nil {
		out = []Event{}
	}
	return out
}

// clientTool names the player's program on the other end of a connection to
// this machine, found through its socket in /proc. Going by the program rather
// than by what was typed means scripts, loops and aliases all count.
//
// Tools open many connections at once, so when a single network tool is
// running the answer is remembered briefly.
func clientTool(proto string, port int) string {
	lastTool.Lock()
	defer lastTool.Unlock()
	if time.Since(lastTool.at) < 300*time.Millisecond {
		return lastTool.name
	}
	procs := playerProcesses()
	names := map[string]bool{}
	for _, p := range procs {
		names[p.comm] = true
	}
	// Usually only one network tool is running, so skip the socket search.
	var only string
	n := 0
	for name := range names {
		if networkTools[name] {
			only = name
			n++
		}
	}
	if n == 1 {
		lastTool.name, lastTool.at = only, time.Now()
		return only
	}
	inode := socketInode(proto, port)
	if inode == "" {
		return ""
	}
	want := "socket:[" + inode + "]"
	for _, p := range procs {
		fds, _ := os.ReadDir(filepath.Join("/proc", p.pid, "fd"))
		for _, fd := range fds {
			if l, _ := os.Readlink(filepath.Join("/proc", p.pid, "fd", fd.Name())); l == want {
				return p.comm
			}
		}
	}
	return ""
}

var lastTool struct {
	sync.Mutex
	name string
	at   time.Time
}

func forgetTool() {
	lastTool.Lock()
	lastTool.at = time.Time{}
	lastTool.Unlock()
}

var networkTools = map[string]bool{
	"subfinder": true, "httpx": true, "dnsx": true, "dig": true, "nslookup": true, "host": true, "delv": true,
	"nmap": true, "curl": true, "wget": true, "openssl": true, "nc": true,
}

type process struct{ pid, comm string }

func playerProcesses() []process {
	var out []process
	dirs, _ := os.ReadDir("/proc")
	for _, d := range dirs {
		if _, err := strconv.Atoi(d.Name()); err != nil {
			continue
		}
		info, err := os.Stat("/proc/" + d.Name())
		if err != nil || info.Sys().(*syscall.Stat_t).Uid != playerUID {
			continue
		}
		comm, _ := os.ReadFile("/proc/" + d.Name() + "/comm")
		out = append(out, process{d.Name(), strings.TrimSpace(string(comm))})
	}
	return out
}

func socketInode(proto string, port int) string {
	suffix := fmt.Sprintf(":%04X", port)
	for _, file := range []string{"/proc/net/" + proto, "/proc/net/" + proto + "6"} {
		data, _ := os.ReadFile(file)
		sc := bufio.NewScanner(bytes.NewReader(data))
		for sc.Scan() {
			f := strings.Fields(sc.Text())
			if len(f) > 9 && strings.HasSuffix(f[1], suffix) && f[7] == strconv.Itoa(playerUID) {
				return f[9]
			}
		}
	}
	return ""
}
