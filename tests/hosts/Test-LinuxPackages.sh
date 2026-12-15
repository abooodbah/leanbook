#!/usr/bin/env bash
# Installs the LeanBook .deb, opens a generated book with the installed
# program (its reader assets from /usr/share/leanbook, its request guard from
# /usr/lib/leanbook), checks that the installed guard stops every request of
# a page without a policy, removes the package and checks that nothing is
# left. Then it opens the same book with the AppImage, which carries its own
# assets and guard. Needs root (or sudo), xvfb-run and dbus-run-session.
#
#   bash tests/hosts/Test-LinuxPackages.sh LeanBook.deb LeanBook.AppImage
set -euo pipefail

if [[ $# -ne 2 ]]; then
  echo "Usage: bash tests/hosts/Test-LinuxPackages.sh <LeanBook.deb> <LeanBook.AppImage>" >&2
  exit 2
fi
deb=$(readlink -f -- "$1")
appimage=$(readlink -f -- "$2")
repo_root=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd -P)
sudo_cmd=""
[[ $(id -u) -eq 0 ]] || sudo_cmd="sudo"

fail() {
  echo "$1" >&2
  exit 1
}

work=$(mktemp -d "${TMPDIR:-/tmp}/leanbook-packages.XXXXXX")
trap 'rm -rf -- "$work"' EXIT
python3 "$repo_root/tests/fixtures/make_books.py" "$work/books" --only small >/dev/null
book="$work/books/small.epub"

# Opens the book with --smoke-test in a new profile, with no assets folder
# named, and prints the smoke line.
open_book() {
  local profile="$work/profile-$RANDOM"
  mkdir -p "$profile/config" "$profile/cache" "$profile/data" "$profile/state"
  env -u LEANBOOK_ASSETS_DIR \
    XDG_CONFIG_HOME="$profile/config" XDG_CACHE_HOME="$profile/cache" \
    XDG_DATA_HOME="$profile/data" XDG_STATE_HOME="$profile/state" \
    LEANBOOK_SMOKE_EXPECT=book WEBKIT_DISABLE_COMPOSITING_MODE=1 GTK_A11Y=none \
    "$@" dbus-run-session -- xvfb-run -a -s "-screen 0 1280x900x24" "$exe" --smoke-test "$book" 2>&1 |
    grep -E "LeanBook Linux smoke: " || true
}

echo "== .deb"
$sudo_cmd apt-get install -y --no-install-recommends "$deb" >/dev/null
exe=/usr/bin/leanbook
[[ -x "$exe" ]] || fail "The .deb did not install $exe"
guard=/usr/lib/leanbook/web-process-extension/libleanbook-request-guard.so
[[ -f "$guard" ]] || fail "The .deb did not install the request guard at $guard"
grep -q "application/epub+zip" /usr/share/applications/io.github.abooodbah.leanbook.desktop ||
  fail "The installed desktop file does not offer LeanBook for EPUB books"
line=$(open_book)
echo "$line" | cut -c1-160
[[ "$line" == *"smoke: PASS"* ]] || fail "The installed LeanBook did not show the book: $line"
python3 "$repo_root/tests/hosts/run_guard.py" --exe "$exe" --module "$guard" --case wiring \
  --wrapper dbus-run-session xvfb-run -a -s "-screen 0 1280x900x24" |
  tail -1 | grep -q PASS || fail "The installed request guard did not stop every request"
echo "The installed guard stopped every request."
$sudo_cmd apt-get remove -y leanbook >/dev/null
for gone in /usr/bin/leanbook /usr/lib/leanbook /usr/share/leanbook \
  /usr/share/applications/io.github.abooodbah.leanbook.desktop; do
  [[ ! -e "$gone" ]] || fail "Removing the .deb left $gone"
done
echo "Removing the .deb left nothing behind."

echo "== AppImage"
chmod +x "$appimage"
exe=$appimage
line=$(open_book APPIMAGE_EXTRACT_AND_RUN=1)
echo "$line" | cut -c1-160
[[ "$line" == *"smoke: PASS"* ]] || fail "The AppImage did not show the book: $line"

echo "LeanBook package lifecycle checks passed."
