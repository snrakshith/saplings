#!/usr/bin/env bash
# Render first; an authorized operator must explicitly opt in to deployment.
set -euo pipefail
umask 077

mode=${1:-}
context=${2:-}
namespace=${3:-}
release=${4:-}
values=${5:-}
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
chart="$script_dir/../deploy/helm/saplings-app"
if [[ ! -d "$chart" ]]; then
  chart="$script_dir/../../../../../packages/infra/helm/saplings-app"
fi
chart="$(cd "$chart" && pwd)"
if [[ "$mode" != plan && "$mode" != apply ]]; then
  echo 'Usage: deploy-helm.sh plan|apply CONTEXT NAMESPACE RELEASE VALUES' >&2
  exit 2
fi
[[ -n "$context" && "$context" != -* ]] || exit 2
[[ "$namespace" =~ ^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$ ]] || exit 2
[[ "$release" =~ ^[a-z]([-a-z0-9]{0,28}[a-z0-9])?$ ]] || exit 2
[[ -f "$values" ]] || exit 2
case "$namespace" in
  default|kube-system|kube-public|kube-node-lease) echo 'Dedicated namespace required' >&2; exit 2 ;;
esac
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
args=(-f "$values" --namespace "$namespace")
if [[ -n "${SAPLINGS_DEPLOY_API_IMAGE:-}" || -n "${SAPLINGS_DEPLOY_WEB_IMAGE:-}" ]]; then
  for image in "${SAPLINGS_DEPLOY_API_IMAGE:-}" "${SAPLINGS_DEPLOY_WEB_IMAGE:-}"; do
    [[ "$image" =~ ^ghcr\.io/[a-z0-9._/-]+@sha256:[0-9a-f]{64}$ ]] || {
      echo 'Both promoted GHCR digest references are required' >&2
      exit 2
    }
  done
  args+=(--set-string "api.image=$SAPLINGS_DEPLOY_API_IMAGE" --set-string "web.image=$SAPLINGS_DEPLOY_WEB_IMAGE")
fi
if [[ -n "${SAPLINGS_DEPLOY_TARGET:-}" ]]; then
  [[ "$SAPLINGS_DEPLOY_TARGET" == staging || "$SAPLINGS_DEPLOY_TARGET" == production ]] || exit 2
  args+=(--set-string "environment=$SAPLINGS_DEPLOY_TARGET")
fi
helm lint "$chart" "${args[@]}" --set-string setup.phase=
helm template "$release" "$chart" "${args[@]}" --set-string setup.phase= > "$tmp/runtime.yaml"
run_id="$(date -u +%s)-$RANDOM"
for phase in migrate bootstrap; do
  helm template "$release-$run_id" "$chart" "${args[@]}" --set "setup.phase=$phase" > "$tmp/$phase.yaml"
done
if [[ "$mode" == plan ]]; then
  echo 'Chart lint and runtime, migration and bootstrap renders passed; no cluster changes made.'
  exit 0
fi
[[ "${SAPLINGS_DEPLOY_CONFIRM:-}" == "$context/$namespace/$release" ]] || {
  echo 'Explicit deployment confirmation required' >&2
  exit 2
}
kubectl --context "$context" get namespace "$namespace" >/dev/null
# The migration must be backward-compatible with the currently deployed runtime.
[[ "${SAPLINGS_MIGRATION_COMPATIBLE:-}" == yes ]] || {
  echo 'Review migration compatibility and recovery plan first' >&2
  exit 2
}
for phase in migrate bootstrap; do
  job="$release-$run_id-$phase"
  kubectl --context "$context" -n "$namespace" create -f "$tmp/$phase.yaml"
  kubectl --context "$context" -n "$namespace" wait --for=condition=complete --timeout=360s "job/$job"
done
helm upgrade --install "$release" "$chart" "${args[@]}" --kube-context "$context" \
  --set-string setup.phase= --atomic --wait --timeout 10m
for component in api web worker; do
  kubectl --context "$context" -n "$namespace" rollout status "deployment/$release-$component" --timeout=300s
done
echo 'Rollout checks passed. Verify external ingress, worker health and provider acceptance separately.'
