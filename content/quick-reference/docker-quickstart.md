# Run the Tools with Docker

Don't want to install Go and a handful of tools? Every tool in [Getting Started](../getting-started.md) has a maintained Docker image. Set up five short shell functions once. After that, the commands in Getting Started and the [Quick Reference](README.md) work unchanged, running in containers instead.

You need Docker: [Docker Desktop](https://docs.docker.com/get-started/get-docker/) on macOS or Windows (use a WSL terminal on Windows), or Docker Engine on Linux.

## 1. Set up the functions (2 minutes)

Paste this into your terminal. To keep the functions in every new terminal, also add it to `~/.bashrc` (bash) or `~/.zshrc` (zsh).

```bash
mkdir -p "$HOME/.asm-docker"

asm_run() {
  local image=$1; shift
  docker run --rm -u "$(id -u):$(id -g)" -e HOME=/home/asm \
    -v "$HOME/.asm-docker:/home/asm" -v "$PWD:/work" -w /work \
    "$image" "$@"
}
subfinder() { asm_run projectdiscovery/subfinder "$@"; }
httpx()     { asm_run projectdiscovery/httpx "$@"; }
nuclei()    { asm_run projectdiscovery/nuclei "$@"; }
nmap()      { asm_run instrumentisto/nmap "$@"; }
gowitness() { asm_run ghcr.io/sensepost/gowitness "$@"; }
```

What `asm_run` does:

| Part | Why |
|---|---|
| `--rm` | Deletes the container when the tool exits. Nothing piles up. |
| `-u "$(id -u):$(id -g)"` | Runs the tool as you, so the files it writes belong to you, not to root. |
| `-v "$HOME/.asm-docker:/home/asm"` | Keeps each tool's settings between runs: subfinder's API keys and nuclei's templates. |
| `-v "$PWD:/work" -w /work` | Lets the tool read and write files in your current folder. |

The images:

| Tool | Image | Maintained by |
|---|---|---|
| subfinder | `projectdiscovery/subfinder` | ProjectDiscovery |
| httpx | `projectdiscovery/httpx` | ProjectDiscovery |
| nuclei | `projectdiscovery/nuclei` | ProjectDiscovery |
| gowitness | `ghcr.io/sensepost/gowitness` | SensePost |
| nmap | `instrumentisto/nmap` | instrumentisto, a community project (Nmap publishes no official image) |

## 2. Run a scan

Docker downloads each image the first time you use it. After that, the commands are exactly those from Getting Started:

```bash
mkdir asm-first-scan && cd asm-first-scan
TARGET=example.com   # replace with a domain you're authorized to scan

subfinder -d "$TARGET" -silent -o subdomains.txt
httpx -l subdomains.txt -silent -status-code -title -tech-detect -rate-limit 10 -o live.txt

cut -d' ' -f1 live.txt | sed -E 's#^[a-z]+://##; s#[:/].*$##' | sort -u > hosts.txt
nmap -iL hosts.txt --top-ports 100 -T2 -oN ports.txt

cut -d' ' -f1 live.txt > urls.txt
gowitness scan file -f urls.txt
```

Then work through [Read the results](../getting-started.md#4-read-the-results).

To check for common exposures, run [nuclei](README.md#check-for-common-exposures). Its first run downloads its templates, about 100 MB, into `~/.asm-docker`; later runs reuse them. At 10 requests a second, the roughly 1,600 exposure checks take a few minutes per host.

## Rules for using tools in containers

**Keep files in the current folder.** A tool sees only the folder you ran it from, and the folders below it. Use relative paths such as `-l subdomains.txt`, not `-l /home/you/scans/subdomains.txt`.

**Pass input files with flags, not pipes.** The functions don't connect your terminal's input to the container, so `cat subdomains.txt | httpx` sends httpx nothing. Use the tool's file flag instead: `-l` for httpx and nuclei, `-iL` for nmap, `-f` for gowitness. Pipes *out* of a tool work as normal.

**Save httpx output with `-o`, not `>`.** Redirected through Docker, httpx writes colour codes into the file. Its `-o` flag writes clean text. If you do redirect, add `-no-color`.

**`localhost` means the container.** To scan something running on your own machine with Docker Desktop, use `host.docker.internal` instead of `localhost`.

**nmap runs unprivileged.** Because the functions run as you, nmap uses a TCP connect scan. Scans that need root, such as SYN scans (`-sS`) and OS detection (`-O`), aren't available. For ASM work, the connect scan is what you want anyway.

## Add API keys for subfinder

With free API keys for its sources, subfinder finds far more subdomains. Put them in `~/.asm-docker/.config/subfinder/provider-config.yaml`, one list per source:

```yaml
virustotal:
  - YOUR_VIRUSTOTAL_KEY
securitytrails:
  - YOUR_SECURITYTRAILS_KEY
```

The [subfinder README](https://github.com/projectdiscovery/subfinder) lists the supported sources.

## Keep the images up to date

The functions reuse whatever version you first downloaded. To update everything:

```bash
for image in projectdiscovery/subfinder projectdiscovery/httpx projectdiscovery/nuclei \
             instrumentisto/nmap ghcr.io/sensepost/gowitness; do
  docker pull "$image"
done
```

## Troubleshooting

**`permission denied while trying to connect to the Docker daemon socket`:** On Linux, add yourself to the `docker` group ([Docker's instructions](https://docs.docker.com/engine/install/linux-postinstall/)), then log out and back in.

**`toomanyrequests` when pulling an image:** Docker Hub limits anonymous downloads. Run `docker login` with a free Docker account, or wait and try again.

**`open subdomains.txt: no such file or directory`:** The file isn't in your current folder. `cd` to where it is, or copy it there.

**nuclei says it `hit github ratelimit`:** Template downloads come from GitHub, which limits requests from shared networks. Wait the time it reports, and run nuclei again.

**gowitness fails on large batches:** Chrome can run out of shared memory inside a container. Add `--shm-size=1g` after `docker run` in `asm_run`.
