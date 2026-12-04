#!/usr/bin/env bash
set -euo pipefail

chart=packages/infra/helm/sapling-quality
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
helm lint "$chart"
helm template quality "$chart" > "$tmp/default.yaml"
test "$(grep -c '^kind: CronJob$' "$tmp/default.yaml")" -eq 1
grep -q 'suspend: true' "$tmp/default.yaml"
grep -q 'concurrencyPolicy: Forbid' "$tmp/default.yaml"
grep -q 'activeDeadlineSeconds: 5400' "$tmp/default.yaml"
grep -q 'successfulJobsHistoryLimit: 2' "$tmp/default.yaml"
grep -q 'failedJobsHistoryLimit: 4' "$tmp/default.yaml"
grep -q 'runAsNonRoot: true' "$tmp/default.yaml"
helm template quality "$chart" --set activeDeadlineSeconds=900 --set-string schedule='0 4 * * *' > "$tmp/custom.yaml"
grep -q 'activeDeadlineSeconds: 900' "$tmp/custom.yaml"
grep -Fq 'schedule: "0 4 * * *"' "$tmp/custom.yaml"
for script in packages/infra/operations/*.sh; do
  bash -n "$script"
done
echo 'Consolidated quality runner Helm and operations checks passed'
