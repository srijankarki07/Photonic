#!/usr/bin/env bash
# Optional Linux codec integration test. Uses only synthetic media.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
samples="$(mktemp -d)"
trap 'rm -rf "$samples"' EXIT

ffmpeg -nostdin -v error -f lavfi -i testsrc2=size=640x480 \
  -frames:v 1 "$samples/test.jpg"
for format in png webp tiff gif bmp avif jxl; do
  ffmpeg -nostdin -v error -i "$samples/test.jpg" -frames:v 1 "$samples/test.$format"
done
heif-enc -q 80 "$samples/test.jpg" -o "$samples/test.heic"
cp "$samples/test.heic" "$samples/test.heif"
ffmpeg -nostdin -v error -i "$samples/test.jpg" -t 1 -c:v libx264 "$samples/test.mp4"

cd "$root/desktop/src-tauri"
PHOTONIC_TEST_MEDIA="$samples" cargo test --locked common_formats -- --ignored
