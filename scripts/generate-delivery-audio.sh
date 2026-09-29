#!/usr/bin/env bash
# Generate project-synthesized temporary audio without external samples.
# Only the two BGM and nine replacement SFX are written. Keep sfx_death and .meta files.
set -euo pipefail

repo_dir="$(cd "$(dirname "$0")/.." && pwd)"
out_dir="${1:-$repo_dir/assets/resources/audio}"
tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT
mkdir -p "$out_dir"

python3 "$repo_dir/scripts/generate_original_audio.py" "$tmp_dir"
python3 "$repo_dir/scripts/generate_placeholder_music_v2.py" "$tmp_dir"
for name in bgm_menu bgm_battle sfx_bomb_place sfx_explosion sfx_player_hurt \
  sfx_enemy_die sfx_coin sfx_skill_pick sfx_ui_click sfx_level_clear sfx_victory; do
  afconvert -f m4af -d aac -b 64000 "$tmp_dir/$name.wav" "$out_dir/$name.m4a"
done
echo "Generated 2 BGM + 9 SFX; sfx_death and resource metadata kept."
