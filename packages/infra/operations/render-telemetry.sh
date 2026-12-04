#!/usr/bin/env bash
set -euo pipefail
umask 077
if [[ $# -ne 3 ]]; then
  echo 'Usage: bash render-telemetry.sh PLAN_DIRECTORY CHART_DIRECTORY NEW_OUTPUT_DIRECTORY' >&2
  exit 2
fi
plan="$(realpath "$1")"
charts="$(realpath "$2")"
output="$3"
test -d "$plan" && test -d "$charts"
namespace="$(jq -er '.namespace | strings' "$plan/chart-lock.json")"
[[ "$namespace" =~ ^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$ ]]
case "$namespace" in default|kube-system|kube-public|kube-node-lease) exit 2;; esac
mkdir -m 700 -- "$output"
for name in metrics logs traces collector; do
  expected="$(jq -er --arg name "$name" '.charts[$name] | strings' "$plan/chart-lock.json")"
  [[ "$expected" =~ ^[a-f0-9]{64}$ ]]
  chart="$charts/$name.tgz"
  test -f "$chart"
  actual="$(sha256sum "$chart" | cut -d' ' -f1)"
  [[ "$actual" == "$expected" ]] || { echo "Chart digest mismatch: $name" >&2; exit 1; }
  helm lint "$chart" -f "$plan/$name.values.json"
  helm template "$name" "$chart" --namespace "$namespace" --include-crds \
    -f "$plan/$name.values.json" > "$output/$name.yaml"
done
cp -- "$plan/network-policy.json" "$output/network-policy.json"
echo 'Rendered only. Review manifests, image digests, secrets, network isolation and scanner evidence before applying.'
