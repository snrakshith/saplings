import type { SecurityPipelineProfile } from '@saplings/types/infra';
export type { SecurityPipelineProfile } from '@saplings/types/infra';

import type { InfrastructurePlan } from './workload.js';

/** Fixed paths and commands; a container profile targets only a disposable local CI image. */
export function createDevSecOpsPlan(
  profile: SecurityPipelineProfile = 'source',
): InfrastructurePlan {
  if (profile !== 'source' && profile !== 'container') throw Error('Unknown security profile');
  const runtime =
    profile === 'container'
      ? `
  runtime:
    runs-on: ubuntu-24.04
    timeout-minutes: 25
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1
        with:
          persist-credentials: false
      - run: mkdir -p security-evidence/dast
      - name: Build disposable image
        id: build
        run: |
          docker build --tag saplings-security:ci .
          docker image inspect saplings-security:ci --format '{{.Id}}' > security-evidence/image-id.txt
      - uses: aquasecurity/trivy-action@ed142fd0673e97e23eac54620cfb913e5ce36c25
        if: always() && steps.build.outcome == 'success'
        with:
          scan-type: image
          image-ref: saplings-security:ci
          severity: HIGH,CRITICAL
          exit-code: '1'
          format: json
          output: security-evidence/container.json
          cache: 'false'
      - uses: aquasecurity/trivy-action@ed142fd0673e97e23eac54620cfb913e5ce36c25
        if: always() && steps.build.outcome == 'success'
        with:
          scan-type: image
          image-ref: saplings-security:ci
          format: cyclonedx
          output: security-evidence/sbom.json
          cache: 'false'
      - name: Start isolated test service
        id: target
        if: always() && steps.build.outcome == 'success'
        run: |
          docker run -d --name saplings-dast --publish 127.0.0.1:18080:3000 saplings-security:ci
          for attempt in $(seq 1 30); do
            if curl --fail --silent --max-time 2 http://127.0.0.1:18080/health; then exit 0; fi
            sleep 2
          done
          exit 1
      - name: ZAP passive baseline
        if: always() && steps.target.outcome == 'success'
        env:
          ZAP_IMAGE: \${{ vars.SAPLINGS_ZAP_IMAGE }}
        run: |
          [[ "$ZAP_IMAGE" =~ ^ghcr\\.io/zaproxy/zaproxy@sha256:[a-f0-9]{64}$ ]]
          chmod a+w security-evidence/dast
          docker pull "$ZAP_IMAGE"
          status=0
          docker run --rm --network host -v "$PWD/security-evidence/dast:/zap/wrk:rw" "$ZAP_IMAGE" zap-baseline.py -t http://127.0.0.1:18080 -m 2 -J zap.json || status=$?
          node infra/security/check-report.mjs zap security-evidence/dast/zap.json http://127.0.0.1:18080
          [[ "$status" == 0 || "$status" == 2 ]]
      - name: Cleanup
        if: always()
        run: docker rm -f saplings-dast || true
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9
        if: always()
        with:
          name: runtime-security-evidence
          path: security-evidence
          if-no-files-found: warn
`
      : '';
  const workflow = `name: DevSecOps
on: [push, pull_request]
permissions:
  contents: read
jobs:
  sast:
    runs-on: ubuntu-24.04
    timeout-minutes: 25
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1
        with:
          persist-credentials: false
      - uses: github/codeql-action/init@915412ff23e8b7659517e607487dbeae018f2934
        with:
          languages: javascript-typescript
          build-mode: none
      - uses: github/codeql-action/analyze@915412ff23e8b7659517e607487dbeae018f2934
        with:
          output: security-evidence/codeql
          upload: never
          upload-database: false
      - run: node infra/security/check-report.mjs sarif security-evidence/codeql
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9
        if: always()
        with:
          name: sast-evidence
          path: security-evidence
          if-no-files-found: warn
  supply-chain:
    runs-on: ubuntu-24.04
    timeout-minutes: 20
    permissions:
      contents: read
      pull-requests: read
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1
        with:
          fetch-depth: 0
          persist-credentials: false
      - run: mkdir -p security-evidence
      - uses: aquasecurity/trivy-action@ed142fd0673e97e23eac54620cfb913e5ce36c25
        with:
          scan-type: fs
          scan-ref: .
          scanners: vuln
          severity: HIGH,CRITICAL
          exit-code: '1'
          format: json
          output: security-evidence/dependencies.json
          cache: 'false'
      - uses: gitleaks/gitleaks-action@e0c47f4f8be36e29cdc102c57e68cb5cbf0e8d1e
        if: always()
        env:
          GITHUB_TOKEN: \${{ secrets.GITHUB_TOKEN }}
          GITLEAKS_VERSION: '8.30.1'
          GITLEAKS_ENABLE_COMMENTS: 'false'
          GITLEAKS_ENABLE_UPLOAD_ARTIFACT: 'false'
          GITLEAKS_ENABLE_SUMMARY: 'false'
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9
        if: always()
        with:
          name: supply-chain-evidence
          path: security-evidence
          if-no-files-found: warn
  iac:
    runs-on: ubuntu-24.04
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1
        with:
          persist-credentials: false
      - run: mkdir -p security-evidence
      - uses: aquasecurity/trivy-action@ed142fd0673e97e23eac54620cfb913e5ce36c25
        with:
          scan-type: config
          scan-ref: .
          severity: HIGH,CRITICAL
          exit-code: '1'
          format: json
          output: security-evidence/iac.json
          cache: 'false'
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9
        if: always()
        with:
          name: iac-evidence
          path: security-evidence
          if-no-files-found: warn
${runtime}`;
  return {
    files: [{ path: '.github/workflows/devsecops.yml', content: workflow }],
    commands: [],
    notes: [
      'Combine with the frozen-install CI profile and committed dependency lockfile.',
      'Include the canonical security report checker from the security asset bundle.',
      'Container profile requires a Dockerfile, port 3000, /health and a reviewed ZAP digest in repository variable SAPLINGS_ZAP_IMAGE.',
      'No deployment, cloud identity, production DAST target or findings bypass is generated.',
      'CodeQL availability depends on repository eligibility. Check scanner evidence and enforce required checks before promotion.',
    ],
  };
}
