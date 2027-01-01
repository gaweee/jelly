#!/bin/sh
# Deploy only a single public resource. Dashboard registration remains explicit.
set -eu
cd "$(dirname "$0")"
: "${HA_SSH_TARGET:?Set HA_SSH_TARGET to the intended SSH user and host}"
dest=${HA_WWW_PATH:-/config/www/jelly}
case "$dest" in /config/www/*) ;; *) echo "Use an absolute folder below /config/www" >&2; exit 2;; esac
case "$dest" in *..*|*[!a-zA-Z0-9_./-]*) exit 2;; esac
npm run build
file=jelly.js
if [ -n "${JELLY_CARD:-}" ]; then
  case "$JELLY_CARD" in *[!a-z0-9-]*) exit 2;; esac
  file=dist/cards/$JELLY_CARD.js
  test -s "$file"
fi
name=${file##*/}
ssh -- "$HA_SSH_TARGET" "set -e; mkdir -p '$dest'; tmp=\$(mktemp '$dest/.jelly.XXXXXX'); cat > \"\$tmp\"; chmod 644 \"\$tmp\"; mv \"\$tmp\" '$dest/$name'" < "$file"
echo "Register /local/${dest#/config/www/}/$name as a JavaScript module."
