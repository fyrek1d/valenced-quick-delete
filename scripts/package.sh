#!/usr/bin/env bash
# Builds both JS plugins, packages installable ZIPs, and regenerates the
# GitHub-Pages-ready repository (pool/ + index.json).
#
# Usage:
#   bun run package
#   PAGES_BASE_URL=https://example.github.io/my-repo bun run package
#
# PAGES_BASE_URL is the static host root, not the pool directory. The index
# points at "$PAGES_BASE_URL/pool/<id>@<version>.zip".

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

for tool in bun jq zip; do
	command -v "$tool" >/dev/null 2>&1 || {
		echo "error: '$tool' is required but was not found on PATH" >&2
		exit 1
	}
done

if [[ -n "${PAGES_BASE_URL:-}" ]]; then
	site_url="$PAGES_BASE_URL"
elif [[ -n "${GITHUB_REPOSITORY:-}" ]]; then
	owner="${GITHUB_REPOSITORY%%/*}"
	repo="${GITHUB_REPOSITORY#*/}"
	owner="${owner,,}"
	site_url="https://${owner}.github.io"
	[[ "$repo" == "${owner}.github.io" ]] || site_url="$site_url/$repo"
else
	site_url="https://fyrek1d.github.io/valenced-plugins"
fi
site_url="${site_url%/}"
if [[ ! "$site_url" =~ ^https?:// ]]; then
	echo "error: PAGES_BASE_URL must start with http:// or https://" >&2
	exit 1
fi
pool_url="$site_url/pool"

bun run build

rm -rf build/dist
mkdir -p build/dist pool

shopt -s nullglob
manifests=(plugins/*/manifest.json themes/*/manifest.json)
if (( ${#manifests[@]} == 0 )); then
	echo "error: no plugin manifests found under plugins/ or themes/" >&2
	exit 1
fi

for manifest in "${manifests[@]}"; do
	dir="$(dirname "$manifest")"
	id="$(jq -r '.id // empty' "$manifest")"
	version="$(jq -r '.version // empty' "$manifest")"
	script="$(jq -r '.dist.script // empty' "$manifest")"

	if [[ -z "$id" || -z "$version" || -z "$script" ]]; then
		echo "error: $manifest needs id, version and dist.script" >&2
		exit 1
	fi
	if [[ ! -f "$dir/build/js/index.js" ]]; then
		echo "error: $dir/build/js/index.js was not produced by the build" >&2
		exit 1
	fi

	stage="$(mktemp -d)"
	trap 'rm -rf "$stage"' EXIT
	cp "$manifest" "$stage/manifest.json"
	cp "$dir/build/js/index.js" "$stage/$script"
	if [[ -d "$dir/assets" ]]; then
		cp -R "$dir/assets" "$stage/assets"
	fi

	zip_path="$PWD/build/dist/$id@$version.zip"
	(cd "$stage" && zip -X -q -r "$zip_path" .)
	rm -rf "$stage"
	trap - EXIT

	cp "$zip_path" "pool/$id@$version.zip"
	echo "Packaged $id@$version -> ${zip_path#"$PWD/"}"
done

bun run generate-index --dist pool --base-url "$pool_url" --out index.json
touch .nojekyll

echo
echo "Repository ready:"
echo "  artifacts: $PWD/pool"
echo "  index:     $PWD/index.json (artifacts under $pool_url)"
