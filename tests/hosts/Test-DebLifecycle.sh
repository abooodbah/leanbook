#!/usr/bin/env bash
# The .deb in a clean Ubuntu 24.04 container that never had LeanBook. Installs
# it with apt, so every dependency must resolve from the Ubuntu archive,
# opens a generated book with the installed program under Xvfb, purges the
# package and checks that no file it installed is left. CI runs it as root in
# a fresh container started with --privileged (WebKit's bwrap sandbox needs
# user namespaces):
#   docker run --rm --privileged -v "$PWD:/w" -w /w ubuntu:24.04 \
#     bash tests/hosts/Test-DebLifecycle.sh release/LeanBook-v0.1.0-linux-x86_64.deb books/small.epub
set -euo pipefail

if [[ $# -ne 2 ]]; then
  echo "Usage: Test-DebLifecycle.sh <LeanBook.deb> <book.epub>" >&2
  exit 2
fi
package=$(realpath -- "$1")
book=$(realpath -- "$2")
export DEBIAN_FRONTEND=noninteractive
fail() { echo "$*" >&2; exit 1; }

if command -v leanbook >/dev/null 2>&1 || [[ -e /usr/share/leanbook ]]; then
  fail "This container already has LeanBook; the test needs one that never had it."
fi
apt-get update -qq
echo "== install"
apt-get install -y --no-install-recommends "$package" >/tmp/install.log 2>&1 || {
  tail -40 /tmp/install.log; fail "The package did not install with its dependencies."; }
grep -E '^(Need to get|[0-9]+ newly installed)' /tmp/install.log || true
dpkg -s leanbook | grep -E '^(Package|Version|Status|Installed-Size):'
dpkg -L leanbook | sort >/tmp/leanbook-files.txt
echo "$(wc -l </tmp/leanbook-files.txt) paths installed"
test -x /usr/bin/leanbook || fail "No /usr/bin/leanbook"
test -f /usr/share/leanbook/assets/reader.html || fail "No reader assets"
test -f /usr/lib/leanbook/web-process-extension/libleanbook-request-guard.so || fail "No request guard"
test -f /usr/share/applications/io.github.abooodbah.leanbook.desktop || fail "No desktop file"
/usr/bin/leanbook --help >/dev/null

echo "== open a book (tools for the test only: Xvfb, D-Bus session)"
apt-get install -y --no-install-recommends xvfb xauth dbus-x11 >/tmp/tools.log 2>&1 || {
  tail -20 /tmp/tools.log; fail "Test tools did not install."; }
export WEBKIT_DISABLE_COMPOSITING_MODE=1 GTK_A11Y=none LEANBOOK_SMOKE_EXPECT=book
output=$(timeout 90 dbus-run-session -- xvfb-run -a /usr/bin/leanbook --smoke-test "$book" 2>&1) || {
  echo "$output" | tail -20; fail "The installed LeanBook failed its smoke test."; }
grep 'LeanBook Linux smoke: PASS' <<<"$output" | cut -c1-160 || {
  echo "$output" | tail -20; fail "The installed LeanBook did not show the book."; }

echo "== purge"
apt-get purge -y leanbook >/tmp/purge.log 2>&1 || { tail -20 /tmp/purge.log; exit 1; }
if dpkg -s leanbook >/dev/null 2>&1; then
  fail "dpkg still knows the package after purge."
fi
left=()
while IFS= read -r path; do
  [[ -z $path || $path == "/." ]] && continue
  if [[ -f $path || -L $path ]]; then
    left+=("$path")
  elif [[ -d $path ]] && [[ $path == *leanbook* ]]; then
    left+=("$path/")
  fi
done </tmp/leanbook-files.txt
if ((${#left[@]} > 0)); then
  printf 'Left after purge: %s\n' "${left[@]}" >&2
  exit 1
fi
echo "LeanBook .deb lifecycle check passed: dependencies resolved, the book opened, nothing left after purge."
