#!/usr/bin/env bash
set -euo pipefail

# Reproducible project-owned placeholder audio. No downloaded samples are used.
# Python creates PCM originals; macOS afconvert encodes AAC/M4A for iOS/Android compatibility.
repo_dir="$(cd "$(dirname "$0")/.." && pwd)"
out_dir="$repo_dir/assets/resources/audio"
tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT

mkdir -p "$out_dir"
python3 "$repo_dir/scripts/generate_original_audio.py" "$tmp_dir"
for wav in "$tmp_dir"/*.wav; do
  name="$(basename "$wav" .wav)"
  afconvert -f m4af -d aac -b 64000 "$wav" "$out_dir/$name.m4a"
done

echo "Generated original AAC audio in $out_dir"
