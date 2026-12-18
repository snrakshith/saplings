# @saplings/infra

## 0.2.4

### Patch Changes

- Updated dependencies [b3dd13b]
  - @saplings/types@1.1.0

## 0.2.3

### Patch Changes

- Updated dependencies [424e414]
  - @saplings/types@1.0.0

## 0.2.2

### Patch Changes

- 0557cde: Bind approvals to the Kubernetes target, preserve active-workload drift observations during updates, and support fenced recovery of interrupted deployments. Bundle provider lockfiles, preflight setup jobs, and restore PostgreSQL archives into the selected database.
- Updated dependencies [0557cde]
  - @saplings/types@0.2.1

## 0.2.1

### Patch Changes

- 4270951: Centralize existing shared public type contracts in a dependency-free package while preserving published import paths.
- Updated dependencies [4270951]
  - @saplings/types@0.2.0

## 0.2.0

### Minor Changes

- f00a557: Add a reusable infrastructure planning package, deployment lifecycle, AWS modules, shared telemetry stack and DevSecOps profiles, reference contracts and category template consumers.

## 0.1.0

- Introduce a shared, side-effect-free Kubernetes workload planner and infrastructure reference API.

- Add deployment lifecycle, independently approved rollbacks, provider contracts, PostgreSQL CAS and AWS remote-state planning.
