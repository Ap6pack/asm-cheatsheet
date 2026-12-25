// The agent is the only custom program in the Real Linux image. It runs as
// root beside the player's shell and does two jobs:
//
//   - plays the simulated internet: DNS, web servers, banners, crt.sh. The
//     machine has no network card, so nothing the player runs can leave it.
//   - tells the website what each command did, over the second serial port.
//
// Everything else the player touches (bash, nmap, httpx, dig...) is the real program.
package main

import (
	"bufio"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"
)

const (
	playerUID  = 1000
	home       = "/home/analyst"
	console    = "/dev/ttyS0"
	control    = "/dev/ttyS1"
	promptPipe = "/run/asm/prompt"
	serviceIP  = "192.0.2.250"
	// Larger files stay in the machine; no objective needs them.
	maxFile, maxFiles = 64 << 10, 40
)

// The one in resolv.conf, then those dnsx, subfinder and httpx use by default.
// rootfs/sbin/asm-init routes them all to this machine.
var resolverIPs = []string{
	"127.0.0.1", "1.1.1.1", "1.0.0.1", "8.8.8.8", "8.8.4.4", "9.9.9.9", "9.9.9.10", "149.112.112.112",
	"77.88.8.8", "77.88.8.1", "208.67.222.222", "208.67.220.220",
}

var quiet = log.New(io.Discard, "", 0)

type netsim struct {
	mu    sync.RWMutex
	spec  *Spec
	open  []net.Listener
	rec   recorder
	certs *certs
}

func (n *netsim) current() *Spec {
	n.mu.RLock()
	defer n.mu.RUnlock()
	return n.spec
}

func (n *netsim) load(s *Spec) error {
	n.mu.Lock()
	defer n.mu.Unlock()
	for _, l := range n.open {
		l.Close()
	}
	n.open = nil
	n.spec = s
	var firstErr error
	for i := range s.Hosts {
		open, err := n.serveHost(&s.Hosts[i])
		n.open = append(n.open, open...)
		if err != nil && firstErr == nil {
			firstErr = err
		}
	}
	return firstErr
}

type message struct {
	Op         string `json:"op"`
	Path       string `json:"path"`
	Cols, Rows uint16
	Now        int64 `json:"now"`
}

type report struct {
	Type    string            `json:"type"`
	Command string            `json:"command,omitempty"`
	Exit    int               `json:"exit"`
	Events  []Event           `json:"events,omitempty"`
	Files   map[string]string `json:"files,omitempty"`
	Error   string            `json:"error,omitempty"`
}

type agent struct {
	net   netsim
	out   *os.File
	outMu sync.Mutex

	mu      sync.Mutex
	shell   *exec.Cmd
	session int
	atimes  map[string]access
	lastCmd string
}

func (a *agent) send(r report) {
	b, _ := json.Marshal(r)
	a.outMu.Lock()
	defer a.outMu.Unlock()
	a.out.Write(append(b, '\n'))
}

func atoi(s string) int { v, _ := strconv.Atoi(s); return v }

func check(err error) {
	if err != nil {
		log.Fatal("agent: ", err)
	}
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == "make-ca" {
		check(makeCA(os.Args[2], os.Args[3]))
		return
	}
	a := &agent{}
	ca, err := tls.LoadX509KeyPair("/etc/asm/ca.crt", "/etc/asm/ca.key")
	check(err)
	ca.Leaf, err = x509.ParseCertificate(ca.Certificate[0])
	check(err)
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	check(err)
	a.net.certs = &certs{ca: ca, key: key, cache: map[string]*tls.Certificate{}}
	a.net.spec = &Spec{}
	for _, ip := range resolverIPs {
		check(a.net.serveDNS(ip))
	}
	check(a.net.serveAPIs())

	a.out, err = os.OpenFile(control, os.O_RDWR|syscall.O_NOCTTY, 0)
	check(err)
	check(os.MkdirAll(filepath.Dir(promptPipe), 0o755))
	check(syscall.Mkfifo(promptPipe, 0o622))
	check(os.Chmod(promptPipe, 0o622))
	go a.watchPrompt()
	go reap()

	a.send(report{Type: "ready"})
	in := bufio.NewScanner(a.out)
	for in.Scan() {
		var m message
		if json.Unmarshal(in.Bytes(), &m) != nil {
			continue
		}
		switch m.Op {
		case "level":
			if err := a.start(m); err != nil {
				a.send(report{Type: "error", Error: err.Error()})
			} else {
				a.send(report{Type: "started"})
			}
		case "resize":
			resize(m.Cols, m.Rows)
		}
	}
}

// reap collects orphans, since the agent is the machine's init.
func reap() {
	for {
		time.Sleep(time.Second)
		dirs, _ := os.ReadDir("/proc")
		for _, d := range dirs {
			pid := atoi(d.Name())
			if pid < 2 {
				continue
			}
			stat, _ := os.ReadFile("/proc/" + d.Name() + "/stat")
			rest := string(stat[strings.LastIndexByte(string(stat), ')')+1:])
			if f := strings.Fields(rest); len(f) > 1 && f[0] == "Z" && f[1] == strconv.Itoa(os.Getpid()) {
				var ws syscall.WaitStatus
				syscall.Wait4(pid, &ws, syscall.WNOHANG, nil)
			}
		}
	}
}

// scopeBlock stops a port scan of a server the client doesn't run, and says why.
func (n *netsim) scopeBlock(h *Host) {
	if !n.rec.add(Event{Type: "scope-block", Host: h.Name}) {
		return
	}
	via := ""
	if h.CNAME != "" {
		via = " (CNAME " + h.CNAME + ")"
	}
	if f, err := os.OpenFile(console, os.O_WRONLY|syscall.O_NOCTTY|syscall.O_NONBLOCK, 0); err == nil {
		fmt.Fprintf(f, "\x1b[1;31mscope-guard: %s is run by %s%s. scope.txt doesn't authorise scanning their servers. Blocked.\x1b[0m\r\n", h.Name, h.Vendor, via)
		f.Close()
	}
}

func resize(cols, rows uint16) {
	f, err := os.OpenFile(console, os.O_RDWR|syscall.O_NOCTTY|syscall.O_NONBLOCK, 0)
	if err != nil {
		return
	}
	defer f.Close()
	size := [4]uint16{rows, cols, 0, 0}
	syscall.Syscall(syscall.SYS_IOCTL, f.Fd(), syscall.TIOCSWINSZ, uintptr(unsafe.Pointer(&size)))
}

// start resets the machine for a level: new world, clean home, new shell.
func (a *agent) start(m message) error {
	data, err := os.ReadFile(m.Path)
	if err != nil {
		return err
	}
	spec := &Spec{}
	if err := json.Unmarshal(data, spec); err != nil {
		return err
	}
	if m.Now > 0 {
		tv := syscall.NsecToTimeval(m.Now * int64(time.Millisecond))
		syscall.Settimeofday(&tv)
	}

	a.mu.Lock()
	defer a.mu.Unlock()
	a.session++
	for _, p := range playerProcesses() {
		syscall.Kill(atoi(p.pid), syscall.SIGKILL)
	}
	entries, _ := os.ReadDir(home)
	for _, e := range entries {
		os.RemoveAll(filepath.Join(home, e.Name()))
	}
	// Sticky and root-owned, so case files can't be deleted or replaced.
	check(os.Chown(home, 0, playerUID))
	check(os.Chmod(home, 0o775|os.ModeSticky))
	if out, err := exec.Command("cp", "-rT", "/etc/asm/skel", home).CombinedOutput(); err != nil {
		log.Print(string(out))
	}
	exec.Command("chown", "-R", "analyst:analyst", home+"/.config").Run()
	readOnly := map[string]bool{}
	for _, f := range spec.ReadOnly {
		readOnly[f] = true
	}
	for name, content := range spec.Files {
		path := filepath.Join(home, filepath.Base(name))
		if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
			return err
		}
		if readOnly[name] {
			os.Chmod(path, 0o444)
		} else {
			os.Chown(path, playerUID, playerUID)
		}
	}
	if err := os.WriteFile("/run/asm/help", []byte(spec.Help), 0o644); err != nil {
		return err
	}
	if err := a.net.load(spec); err != nil {
		return err
	}
	a.net.rec.take()
	a.lastCmd = ""
	_, a.atimes = a.snapshot(nil)
	resize(m.Cols, m.Rows)
	go a.runShell(a.session, spec.Target)
	return nil
}

// runShell keeps the player in a shell: `exit` just starts another.
func (a *agent) runShell(session int, target string) {
	for {
		tty, err := os.OpenFile(console, os.O_RDWR|syscall.O_NOCTTY, 0)
		if err != nil {
			return
		}
		exec.Command("stty", "-F", console, "sane", "-echoctl", "iutf8", "erase", "^?").Run()
		cmd := exec.Command("/bin/bash", "--rcfile", "/etc/asm/bashrc", "-i")
		cmd.Stdin, cmd.Stdout, cmd.Stderr = tty, tty, tty
		cmd.Dir = home
		cmd.Env = []string{
			"HOME=" + home, "USER=analyst", "LOGNAME=analyst", "SHELL=/bin/bash", "TERM=xterm-256color",
			"PATH=/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin", "LANG=C.UTF-8", "TARGET=" + target,
		}
		cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true, Setctty: true, Credential: &syscall.Credential{Uid: playerUID, Gid: playerUID}}
		started := time.Now()
		a.mu.Lock()
		if a.session != session {
			a.mu.Unlock()
			tty.Close()
			return
		}
		err = cmd.Start()
		a.lastCmd = ""
		a.mu.Unlock()
		if err == nil {
			cmd.Wait()
		}
		tty.Close()
		if time.Since(started) < time.Second {
			time.Sleep(time.Second)
		}
	}
}

// watchPrompt reads what the shell writes before each prompt: the last exit
// status and its history entry, "12 0 7 dig example.com" being the exit status
// of the 7th command.
func (a *agent) watchPrompt() {
	pipe, err := os.OpenFile(promptPipe, os.O_RDWR, 0)
	check(err)
	in := bufio.NewReader(pipe)
	for {
		line, err := in.ReadString(0)
		if err != nil {
			return
		}
		exit, rest, _ := strings.Cut(strings.TrimRight(line, "\x00\n"), " ")
		rest = strings.TrimSpace(rest)
		_, command, _ := strings.Cut(rest, " ")
		a.mu.Lock()
		// The history number is the same when the player just pressed Enter.
		ran := rest != "" && rest != a.lastCmd
		a.lastCmd = rest
		files, atimes := a.snapshot(a.atimes)
		a.atimes = atimes
		events := a.net.rec.take()
		forgetTool()
		a.mu.Unlock()
		if !ran {
			continue
		}
		a.send(report{Type: "command", Command: strings.TrimSpace(command), Exit: atoi(exit), Events: events, Files: files})
	}
}

type access struct {
	inode uint64
	at    syscall.Timespec
}

// snapshot returns the text files in the home directory and when each was last
// read. Files read since `before` are reported as read. The home directory is
// mounted with strictatime, and the copies here are read without touching it.
func (a *agent) snapshot(before map[string]access) (map[string]string, map[string]access) {
	files, atimes := map[string]string{}, map[string]access{}
	entries, _ := os.ReadDir(home)
	for _, e := range entries {
		if !e.Type().IsRegular() || strings.HasPrefix(e.Name(), ".") || len(files) >= maxFiles {
			continue
		}
		path := filepath.Join(home, e.Name())
		var st syscall.Stat_t
		if syscall.Lstat(path, &st) != nil || st.Size > maxFile {
			continue
		}
		now := access{st.Ino, st.Atim}
		atimes[e.Name()] = now
		if old, ok := before[e.Name()]; ok && old.inode == now.inode && old.at != now.at {
			a.net.rec.add(Event{Type: "read", File: e.Name()})
		}
		fd, err := syscall.Open(path, syscall.O_RDONLY|syscall.O_NOATIME|syscall.O_NOFOLLOW, 0)
		if err != nil {
			continue
		}
		f := os.NewFile(uintptr(fd), path)
		b, _ := io.ReadAll(io.LimitReader(f, maxFile))
		f.Close()
		files[e.Name()] = strings.ToValidUTF8(string(b), "?")
	}
	return files, atimes
}
