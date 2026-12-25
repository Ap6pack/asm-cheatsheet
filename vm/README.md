# Real Linux for Shadow Hunt

This folder builds the Linux machine that players can start on World 1 levels.
It is a real Alpine Linux with the real recon tools, and it runs in the browser
tab in [v86](https://github.com/copy/v86), an x86 PC emulator. It has no network
card. The only server its tools can reach is the **agent**, a small program
inside the machine that plays the internet.

## How it works

1. The page restores a snapshot of a machine that has already booted, so the
   prompt is ready in seconds. Files that the snapshot doesn't hold in memory
   are downloaded when something first reads them.
2. The page writes the level (`machineSpec` in
   `website/src/lib/game/linux/spec.ts`) into the machine and asks the agent to
   load it. The agent resets the player's home directory and starts a new shell.
   The image itself knows nothing about any world.
3. The player's tools ask the agent for DNS, HTTP, TLS, crt.sh and service
   banners. Public resolvers such as 1.1.1.1 lead to it too.
4. When the prompt comes back, the agent reports what the command did: names
   resolved, sites probed, hosts scanned, files read. The website scores that.

The first serial port carries the player's shell. The second carries messages
between the page and the agent, one JSON object per line.

| Path | Purpose |
|---|---|
| `build.sh` | Builds everything, from downloads to the release archive |
| `agent/` | The simulated internet and the reports, in Go |
| `rootfs/` | Files added to Alpine: start-up script, shell and tool settings |
| `lib/trim.mjs` | Cuts fingerprint databases to what the game needs |
| `lib/snapshot.mjs` | Boots the machine, warms it up and saves it |
| `lib/play.ts` | Plays the levels' solutions on the machine and scores them |

## Building

You need an x86-64 Linux with root, Go, Node 22.15 or later, curl, and
`pnpm install` done in `website/`. It takes a few minutes.

```bash
vm/build.sh                        # results in vm/.build
cd website
VERBOSE=1 pnpm exec tsx ../vm/lib/play.ts ../vm/.build/dist
LINUX_IMAGE=../vm/.build/linux-image.tar pnpm dev
```

`play.ts` must win every level with three stars before you publish an image. Name
levels after the path to play only those. Don't run two machines at once: they
slow each other down and tools time out.

## Publishing

The image is too big for the repository. `build.sh` writes `linux-image.tar` and
updates `website/src/lib/game/linux/image.json` with its version and hash:

1. Create a GitHub release with the tag `linux-image-<version>` and attach
   `linux-image.tar`.
2. Commit `image.json`. The next website build downloads that release.

## Adding a world

Add its id to `MACHINE_WORLDS` in `spec.ts` once `play.ts` wins its levels. If
its levels use tools the image lacks, add them to `build.sh` and
`MACHINE_TOOLS`, and teach the agent what they ask for.

## Licences

`LICENSES.txt` ships with the image, followed by a list of every package and
Go module in it. Nmap has its own licence, the [NPSL](https://nmap.org/npsl/). It
allows free redistribution under its terms. Putting Nmap in a paid or closed
product needs a [commercial licence](https://nmap.org/oem/) from its authors.
