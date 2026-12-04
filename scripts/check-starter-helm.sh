#!/usr/bin/env bash
set -euo pipefail

chart=packages/infra/helm/saplings-app
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
digest="$(printf '%064d' 0)"
args=(
  --set-string "api.image=example.invalid/api@sha256:$digest"
  --set-string "web.image=example.invalid/web@sha256:$digest"
  --set-string existingRuntimeSecret=runtime-test
  --set-string existingSigningSecret=signing-test
  --set-string existingTlsSecret=tls-test
  --set-string setup.existingMigrationSecret=migration-test
  --set-string setup.existingBootstrapSecret=bootstrap-test
)
if [[ -f templates/starter/scripts/deploy-helm.sh ]]; then
  deploy=templates/starter/scripts/deploy-helm.sh
else
  deploy=scripts/deploy-helm.sh
fi
bash -n "$deploy"
helm version --short
helm lint "$chart" "${args[@]}"
helm template closure "$chart" "${args[@]}" > "$tmp/runtime.yaml"
test "$(grep -c '^kind: PodDisruptionBudget$' "$tmp/runtime.yaml")" -eq 2
test "$(grep -c '^kind: Deployment
test "$(grep -c 'maxUnavailable: 0, maxSurge: 1' "$tmp/runtime.yaml")" -eq 2
if grep -Eq '(name|secretName): "?(migration-test|bootstrap-test)"?' "$tmp/runtime.yaml"; then
  echo 'Setup credentials leaked into runtime' >&2
  exit 1
fi
helm template closure "$chart" "${args[@]}" --set api.replicas=1 --set web.replicas=1 > "$tmp/single.yaml"
if grep -q '^kind: PodDisruptionBudget$' "$tmp/single.yaml"; then
  echo 'Unexpected single-replica disruption budget' >&2
  exit 1
fi
for phase in migrate bootstrap; do
  helm template closure "$chart" "${args[@]}" --set "setup.phase=$phase" > "$tmp/$phase.yaml"
  test "$(grep -c '^kind: Job$' "$tmp/$phase.yaml")" -eq 1
  if grep -Eq '^kind: (Deployment|PodDisruptionBudget)$' "$tmp/$phase.yaml"; then
    echo 'Setup render included runtime objects' >&2
    exit 1
  fi
done
grep -Eq 'name: "?migration-test"?' "$tmp/migrate.yaml"
grep -q 'secretName: "bootstrap-test"' "$tmp/bootstrap.yaml"
if grep -Eq 'name: "?migration-test"?' "$tmp/bootstrap.yaml"; then
  echo 'Migration credential leaked into bootstrap' >&2
  exit 1
fi
if helm template closure "$chart" "${args[@]}" --set-string api.image=example.invalid/api:latest > /dev/null 2>&1; then
  echo 'Mutable API image unexpectedly accepted' >&2
  exit 1
fi
if helm template closure "$chart" "${args[@]}" --set-string environment=development > /dev/null 2>&1; then
  echo 'Invalid deployment environment unexpectedly accepted' >&2
  exit 1
fi
cat > "$tmp/values.yaml" <<EOF
api:
  image: example.invalid/api@sha256:$digest
web:
  image: example.invalid/web@sha256:$digest
existingRuntimeSecret: runtime-test
existingSigningSecret: signing-test
existingTlsSecret: tls-test
EOF
bash "$deploy" plan test-context test-namespace test-release "$tmp/values.yaml"
if SAPLINGS_DEPLOY_CONFIRM= bash "$deploy" apply test-context test-namespace test-release "$tmp/values.yaml"; then
  echo 'Unconfirmed deployment unexpectedly accepted' >&2
  exit 1
fi
echo 'Helm render and negative-path checks passed'
 "$tmp/runtime.yaml")" -eq 3
helm template closure "$chart" "${args[@]}" --set infisicalAutoReload=true > "$tmp/infisical.yaml"
test "$(grep -c 'secrets.infisical.com/auto-reload:' "$tmp/infisical.yaml")" -eq 3
test "$(grep -c 'maxUnavailable: 0, maxSurge: 1' "$tmp/runtime.yaml")" -eq 2
if grep -Eq '(name|secretName): "?(migration-test|bootstrap-test)"?' "$tmp/runtime.yaml"; then
  echo 'Setup credentials leaked into runtime' >&2
  exit 1
fi
helm template closure "$chart" "${args[@]}" --set api.replicas=1 --set web.replicas=1 > "$tmp/single.yaml"
if grep -q '^kind: PodDisruptionBudget$' "$tmp/single.yaml"; then
  echo 'Unexpected single-replica disruption budget' >&2
  exit 1
fi
for phase in migrate bootstrap; do
  helm template closure "$chart" "${args[@]}" --set "setup.phase=$phase" > "$tmp/$phase.yaml"
  test "$(grep -c '^kind: Job$' "$tmp/$phase.yaml")" -eq 1
  if grep -Eq '^kind: (Deployment|PodDisruptionBudget)$' "$tmp/$phase.yaml"; then
    echo 'Setup render included runtime objects' >&2
    exit 1
  fi
done
grep -Eq 'name: "?migration-test"?' "$tmp/migrate.yaml"
grep -q 'secretName: "bootstrap-test"' "$tmp/bootstrap.yaml"
if grep -Eq 'name: "?migration-test"?' "$tmp/bootstrap.yaml"; then
  echo 'Migration credential leaked into bootstrap' >&2
  exit 1
fi
if helm template closure "$chart" "${args[@]}" --set-string api.image=example.invalid/api:latest > /dev/null 2>&1; then
  echo 'Mutable API image unexpectedly accepted' >&2
  exit 1
fi
if helm template closure "$chart" "${args[@]}" --set-string environment=development > /dev/null 2>&1; then
  echo 'Invalid deployment environment unexpectedly accepted' >&2
  exit 1
fi
cat > "$tmp/values.yaml" <<EOF
api:
  image: example.invalid/api@sha256:$digest
web:
  image: example.invalid/web@sha256:$digest
existingRuntimeSecret: runtime-test
existingSigningSecret: signing-test
existingTlsSecret: tls-test
EOF
bash "$deploy" plan test-context test-namespace test-release "$tmp/values.yaml"
if SAPLINGS_DEPLOY_CONFIRM= bash "$deploy" apply test-context test-namespace test-release "$tmp/values.yaml"; then
  echo 'Unconfirmed deployment unexpectedly accepted' >&2
  exit 1
fi
echo 'Helm render and negative-path checks passed'
