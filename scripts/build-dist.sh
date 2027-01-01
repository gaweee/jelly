#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
node scripts/generate-inline-assets.mjs
node scripts/build.mjs
