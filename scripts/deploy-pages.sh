#!/usr/bin/env sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
APP_DIR=$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)
CUSTOM_DOMAIN="${CUSTOM_DOMAIN:-breathe.brand.io.vn}"
PAGES_BRANCH="${PAGES_BRANCH:-gh-pages}"
REMOTE_URL=$(git -C "$APP_DIR" remote get-url origin)

TMP_DIR=$(mktemp -d "${TMPDIR:-/tmp}/breathe-pages.XXXXXX")
cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

cp -R "$APP_DIR/public/." "$TMP_DIR/"
sed 's|<title>Breathe · Xem thử</title>|<title>Breathe · My 2027</title>|' \
  "$APP_DIR/public/preview.html" > "$TMP_DIR/index.html"
touch "$TMP_DIR/.nojekyll"
if [ -n "$CUSTOM_DOMAIN" ]; then
  printf '%s\n' "$CUSTOM_DOMAIN" > "$TMP_DIR/CNAME"
fi

git -C "$TMP_DIR" init -b "$PAGES_BRANCH" >/dev/null
git -C "$TMP_DIR" add -A
git -C "$TMP_DIR" commit -m "Deploy GitHub Pages (${CUSTOM_DOMAIN:-default})" >/dev/null
git -C "$TMP_DIR" remote add origin "$REMOTE_URL"
git -C "$TMP_DIR" push --force origin "$PAGES_BRANCH"
echo "Deployed to branch '$PAGES_BRANCH' (${CUSTOM_DOMAIN:-default})"
