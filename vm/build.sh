#!/usr/bin/env bash
# Build the Real Linux image: an Alpine root filesystem for 32-bit x86 (the
# processor v86 emulates), the recon tools compiled from source, and the agent.
# Needs an x86-64 Linux with root (for chroot), Go, Node 22.15+ and
# curl. See README.md.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
work=${WORK:-$here/.build}

ALPINE=3.25.1
MIRROR=https://dl-cdn.alpinelinux.org/alpine/v${ALPINE%.*}
MINIROOTFS_SHA256=791a9ba30055c227a16aa05a0a21fc8c5c25c148861b0ce238c6082ca892d17e
V86_COMMIT=9b419d29ba795dc6b2948e21fd2ffdc9a09135d2
SEABIOS_SHA256=73e3f359102e3a9982c35fce98eb7cd08f18303ac7f1ba6ebfbe6cdc1c244d98
VGABIOS_SHA256=a4bc0d80cc3ca028c73dafa8fee396b8d054ce87ebd8abfbd31b06b437607880
SUBFINDER=v2.17.0
HTTPX=v1.13.1
DNSX=v1.3.1

mkdir -p "$work"/{dl,apk,gobin,boot,www}

fetch() { # url file sha256
  [ -f "$2" ] || curl -fsSL --retry 3 -o "$2" "$1"
  echo "$3  $2" | sha256sum -c --quiet
}

echo "== Base system"
# The minirootfs supplies Alpine's signing keys; apk then checks every package.
fetch "$MIRROR/releases/x86/alpine-minirootfs-$ALPINE-x86.tar.gz" "$work/dl/minirootfs.tgz" "$MINIROOTFS_SHA256"
fetch https://raw.githubusercontent.com/copy/v86/$V86_COMMIT/bios/seabios.bin "$work/www/seabios.bin" "$SEABIOS_SHA256"
fetch https://raw.githubusercontent.com/copy/v86/$V86_COMMIT/bios/vgabios.bin "$work/www/vgabios.bin" "$VGABIOS_SHA256"
tar xzf "$work/dl/minirootfs.tgz" -C "$work/apk" ./etc/apk/keys
if [ ! -x "$work/apk/sbin/apk.static" ]; then
  apk=$(curl -fsSL "$MIRROR/main/x86_64/" | grep -o 'apk-tools-static-[^"]*\.apk' | head -1)
  curl -fsSL "$MIRROR/main/x86_64/$apk" | tar xz -C "$work/apk" sbin/apk.static 2>/dev/null
fi

fs=$work/fs
rm -rf "$fs"
mkdir -p "$fs/etc/apk"
cp -r "$work/apk/etc/apk/keys" "$fs/etc/apk/"
"$work/apk/sbin/apk.static" --root "$fs" --arch x86 --initdb --no-cache --quiet \
  -X "$MIRROR/main" -X "$MIRROR/community" add \
  alpine-base bash bash-completion bind-tools ca-certificates coreutils curl file findutils gawk grep \
  jq less linux-virt nano nmap nmap-scripts openssl sed tree

echo "== Tools and agent"
export GOOS=linux GOARCH=386 CGO_ENABLED=0
build_tool() { # name module@version
  [ -f "$work/gobin/$1-${2##*@}-slim" ] && return
  # go install refuses GOBIN when cross-compiling, so build from a scratch module.
  local mod; mod=$(mktemp -d)
  (cd "$mod" && go mod init scratch 2>/dev/null && go get "$2" 2>/dev/null &&
    slim_modules &&
    go list -deps -f '{{with .Module}}{{.Path}} {{.Version}} {{.Dir}}{{end}}' "${2%@*}" | sort -u > "$work/gobin/$1-modules" &&
    while read -r path version dir; do
      [ -n "$dir" ] || continue
      echo "$path $version"
      find "$dir" -maxdepth 1 -iname 'licen[sc]e*' -o -maxdepth 1 -iname 'copying*' -o -maxdepth 1 -iname 'notice*' | xargs -r -d '\n' cat
      printf '\n%s\n' ----------------------------------------
    done < "$work/gobin/$1-modules" > "$work/gobin/$1-licenses" &&
    go build -trimpath -ldflags='-s -w' -o "$work/gobin/$1-${2##*@}-slim" "${2%@*}")
  rm -rf "$mod"
}
# In a scratch module: use copies of two data modules with trimmed databases.
slim_modules() {
  local m dir
  for m in wappalyzergo cdncheck; do
    dir=$(go list -m -f '{{.Dir}}' "github.com/projectdiscovery/$m" 2>/dev/null) || dir=
    if [ -z "$dir" ]; then mkdir "slim-$m"; echo '{"apps":{}}' > "slim-$m/fingerprints_data.json"; echo '{}' > "slim-$m/sources_data.json"
    else cp -r "$dir" "slim-$m"; chmod -R u+w "slim-$m"; go mod edit -replace "github.com/projectdiscovery/$m=./slim-$m"; fi
  done
  node "$here/lib/trim.mjs" go slim-wappalyzergo slim-cdncheck
}
build_tool subfinder "github.com/projectdiscovery/subfinder/v2/cmd/subfinder@$SUBFINDER"
build_tool httpx "github.com/projectdiscovery/httpx/cmd/httpx@$HTTPX"
build_tool dnsx "github.com/projectdiscovery/dnsx/cmd/dnsx@$DNSX"
(cd "$here/agent" && go vet . && go build -trimpath -ldflags='-s -w' -o "$work/asm-agent" .)
unset GOOS GOARCH
(cd "$here/agent" && CGO_ENABLED=0 go build -o "$work/agent-host" .)

install -d "$fs/usr/local/bin" "$fs/usr/local/sbin"
install -m755 "$work/gobin/subfinder-$SUBFINDER-slim" "$fs/usr/local/bin/subfinder"
install -m755 "$work/gobin/httpx-$HTTPX-slim" "$fs/usr/local/bin/httpx"
install -m755 "$work/gobin/dnsx-$DNSX-slim" "$fs/usr/local/bin/dnsx"
install -m755 "$work/asm-agent" "$fs/usr/local/sbin/asm-agent"
cp -r "$here/rootfs/." "$fs/"
chmod 755 "$fs/sbin/asm-init"

echo "== Configuration"
node "$here/lib/trim.mjs" nmap "$fs/usr/share/nmap"
"$work/agent-host" make-ca "$fs/etc/asm/ca.crt" "$fs/etc/asm/ca.key"
cat "$fs/etc/asm/ca.crt" >> "$fs/etc/ssl/certs/ca-certificates.crt"
echo 'nameserver 127.0.0.1' > "$fs/etc/resolv.conf"
echo 'asm-lab' > "$fs/etc/hostname"
printf '127.0.0.1 localhost asm-lab\n' > "$fs/etc/hosts"
echo 'analyst:x:1000:1000:Analyst:/home/analyst:/bin/bash' >> "$fs/etc/passwd"
echo 'analyst:x:1000:' >> "$fs/etc/group"
echo 'analyst:!::0:::::' >> "$fs/etc/shadow"
mkdir -p "$fs/home/analyst" "$fs/proc" "$fs/sys" "$fs/dev" "$fs/run" "$fs/tmp"

echo "== Kernel and boot files"
kver=$(ls "$fs/lib/modules")
cp "$fs/boot/vmlinuz-virt" "$work/www/vmlinuz"
boot=$work/initrd
rm -rf "$boot"
mkdir -p "$boot"/{bin,lib,mnt,dev,proc}
cp "$fs/bin/busybox" "$boot/bin/"
cp "$fs"/lib/ld-musl-i386.so.1 "$boot/lib/"
mods="$fs/lib/modules/$kver/kernel"
for m in fs/netfs/netfs net/9p/9pnet net/9p/9pnet_virtio fs/9p/9p; do
  f=$(ls "$mods/$m".ko* | head -1)
  gzip -dcf "$f" > "$boot/lib/$(basename "$m").ko"
done
cat > "$boot/init" <<'INIT'
#!/bin/busybox sh
/bin/busybox mount -t devtmpfs dev /dev
for m in netfs 9pnet 9pnet_virtio 9p; do /bin/busybox insmod /lib/$m.ko; done
/bin/busybox mount -t 9p -o trans=virtio,version=9p2000.L,cache=loose,msize=131072 host9p /mnt || exec /bin/busybox sh
exec /bin/busybox switch_root /mnt /sbin/asm-init
INIT
chmod 755 "$boot/init"
(cd "$boot" && find . | "$here/lib/cpio.mjs" "$boot" | gzip -9 > "$work/www/initrd.gz")
# Name, version, licence and source of every Alpine package, for LICENSES.txt.
awk -F: -v OFS='  ' '{ k = $1; v = substr($0, 3) }
  k == "P" { p = v } k == "V" { ver = v } k == "L" { l = v } k == "o" { o = v } k == "c" { c = v }
  /^$/ && p { print p " " ver, l, "https://gitlab.alpinelinux.org/alpine/aports/-/tree/" c "  (" o ")"; p = "" }' \
  "$fs/lib/apk/db/installed" "$fs/usr/lib/apk/db/installed" 2>/dev/null | sort -u > "$work/packages.txt" || true
[ -s "$work/packages.txt" ]
# The machine starts from a snapshot, so players never need the kernel files or modules.
rm -rf "$fs/boot" "$fs/lib/modules" "$fs/lib/apk" "$fs/var/cache" "$fs/usr/share/man" "$fs/usr/share/doc"

echo "== Files and snapshot"
rm -rf "$work/dist"
node "$here/lib/pack-fs.mjs" "$fs" "$work/dist"
{
  cat "$here/LICENSES.txt"
  printf '\n\nALPINE LINUX PACKAGES\n\n'; cat "$work/packages.txt"
  printf '\n\nNMAP\n\n'; cat "$here/NMAP-LICENSE.txt"
  printf '\n\nGO MODULES in subfinder, httpx and dnsx\n\n'; cat "$work"/gobin/{subfinder,httpx,dnsx}-licenses
} > "$work/dist/LICENSES.txt"
[ -n "${NO_SNAPSHOT:-}" ] || node "$here/lib/snapshot.mjs" "$work"
node "$here/lib/release.mjs" "$work"
