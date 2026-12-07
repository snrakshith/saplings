// Pure task acceptance policy; no network or state mutation.
export const definitions = {
  'IDP-02-049': {
    github: {
      repository: '@repository',
      commit: '@commit',
      digest: '$artifactDigest',
      artifactId: '$artifactId',
    },
    artifact: {
      digest: '$artifactDigest',
      bytes: '+',
    },
  },
  'IDP-03-051': {
    identity: {
      tenant: '@tenant',
      provisioned: 'true',
      principalCount: '+',
    },
    gateway: {
      tenant: '@tenant',
      routeReady: 'true',
      crossTenantDenied: 'true',
    },
    database: {
      tenant: '@tenant',
      recordPresent: 'true',
      unique: 'true',
    },
  },
  'IDP-03-052': {
    identity: {
      tenant: '@tenant',
      activeTokenDenied: 'true',
      refreshDenied: 'true',
    },
    gateway: {
      tenant: '@tenant',
      protectedCallDenied: 'true',
    },
    application: {
      tenant: '@tenant',
      providerCallDenied: 'true',
      crossTenantUnaffected: 'true',
    },
  },
  'IDP-04-051': {
    oidc: {
      issuer: '$issuer',
      issuerValidated: 'true',
      pkce: 'true',
      nonce: 'true',
      jwksRotation: 'true',
      refreshReplayDenied: 'true',
    },
    browser: {
      issuer: '$issuer',
      login: 'true',
      providerLogout: 'true',
      sessionRevoked: 'true',
    },
  },
  'IDP-05-053': {
    tls: {
      hostname: '$hostname',
      certificateTrusted: 'true',
      hostnameVerified: 'true',
      protocol: 'tls',
      certificateDays: '>minCertificateDays',
    },
    ingress: {
      hostname: '$hostname',
      spoofedForwardedDenied: 'true',
      directBackendDenied: 'true',
      secureCookie: 'true',
      httpOnlyCookie: 'true',
      csrfDenied: 'true',
    },
  },
  'IDP-05-054': {
    database: {
      replicaPromoted: 'true',
      oldWriterFenced: 'true',
      integrityVerified: 'true',
      acknowledgedWritesLost: '0',
      recoveryMs: '<maxRecoveryMs',
      rpoMs: '<maxRpoMs',
    },
    application: {
      readWriteRecovered: 'true',
      duplicateWrites: '0',
      recoveryMs: '<maxRecoveryMs',
    },
  },
  'IDP-05-055': {
    destination: {
      destinationId: '$destinationId',
      encrypted: 'true',
      separateFailureDomain: 'true',
      digest: '$backupDigest',
    },
    recovery: {
      digest: '$backupDigest',
      isolated: 'true',
      integrityVerified: 'true',
      authorizationVerified: 'true',
      recoveryMs: '<maxRecoveryMs',
      rpoMs: '<maxRpoMs',
    },
  },
  'IDP-07-050': {
    application: {
      eventId: '$eventId',
      tenant: '@tenant',
      eventEmitted: 'true',
    },
    analytics: {
      eventId: '$eventId',
      tenant: '@tenant',
      project: '@project',
      persisted: 'true',
      duplicateCount: '0',
    },
  },
  'IDP-08-049': {
    config: {
      revision: '$revision',
      digest: '$configDigest',
      published: 'true',
    },
    client: {
      revision: '$revision',
      digest: '$configDigest',
      intendedCohort: 'true',
      excludedCohortDenied: 'true',
      killSwitchDisabled: 'true',
    },
  },
  'IDP-09-049': {
    aws: {
      account: '$account',
      region: '$region',
      resourceId: '$resourceId',
      resourcePresent: 'true',
    },
    kubernetes: {
      imageDigest: '$imageDigest',
      workload: '$workload',
      readyReplicas: '>minReadyReplicas',
      healthy: 'true',
    },
    application: {
      healthy: 'true',
      scopeVerified: 'true',
    },
  },
  'IDP-09-050': {
    infisical: {
      reference: '$reference',
      previousVersion: '$previousVersion',
      version: '$version',
      rotated: 'true',
    },
    kubernetes: {
      reference: '$reference',
      version: '$version',
      generationCurrent: 'true',
    },
    application: {
      version: '$version',
      reconciled: 'true',
      oldCredentialDenied: 'true',
    },
  },
  'IDP-09-051': {
    metrics: {
      correlation: '$correlation',
      scoped: 'true',
      samples: '+',
    },
    logs: {
      correlation: '$correlation',
      scoped: 'true',
      records: '+',
      redactionVerified: 'true',
    },
    traces: {
      correlation: '$correlation',
      scoped: 'true',
      spans: '+',
      redactionVerified: 'true',
    },
  },
  'IDP-10-053': {
    attestation: {
      repository: '@repository',
      commit: '@commit',
      digest: '$artifactDigest',
      issuer: '$issuer',
      signatureVerified: 'true',
      builderTrusted: 'true',
      subjectVerified: 'true',
    },
    artifact: {
      digest: '$artifactDigest',
      bytes: '+',
    },
  },
  'IDP-10-054': {
    load: {
      requests: '>minRequests',
      durationMs: '>minDurationMs',
      p95Ms: '<maxP95Ms',
      errorBps: '<maxErrorBps',
    },
    security: {
      unresolvedCritical: '0',
      unresolvedHigh: '0',
      crossTenantDenied: 'true',
      rateLimitVerified: 'true',
      reviewed: 'true',
    },
  },
  'IDP-11-049': {
    adapter: {
      adapterId: '$adapterId',
      provider: '$provider',
      contractVersion: '$contractVersion',
      credentialsVerified: 'true',
      operationSucceeded: 'true',
      failureHandled: 'true',
      scopeDenied: 'true',
    },
    provider: {
      adapterId: '$adapterId',
      provider: '$provider',
      receiptVerified: 'true',
      cleanupVerified: 'true',
    },
  },
};
function fail(code) {
  throw Error(code);
}

function exact(v, keys) {
  if (
    !v ||
    typeof v !== 'object' ||
    Array.isArray(v) ||
    Object.keys(v).length !== keys.length ||
    keys.some((k) => !Object.hasOwn(v, k))
  )
    fail('INVALID_FIELDS');
  return v;
}

function identifier(v) {
  return typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:/@-]{0,255}$/.test(v);
}

function digest(v) {
  return typeof v === 'string' && /^sha256:[a-f0-9]{64}$/.test(v);
}

function finite(v) {
  return Number.isSafeInteger(v) && v >= 0;
}

function validateScope(v) {
  exact(v, [
    'repository',
    'commit',
    'environment',
    'environmentId',
    'project',
    'tenant',
    'campaign',
  ]);
  if (
    typeof v.repository !== 'string' ||
    !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(v.repository) ||
    typeof v.commit !== 'string' ||
    !/^[a-f0-9]{40}$/.test(v.commit) ||
    !['staging', 'production'].includes(v.environment) ||
    !['environmentId', 'project', 'tenant', 'campaign'].every((k) => identifier(v[k])) ||
    /^(mock|local|fixture|test|in-memory)(?:$|[-_.:/])/i.test(v.environmentId)
  )
    fail('INVALID_SCOPE');
  return v;
}

function expectations(task, expected) {
  const fields = new Set(
    Object.values(definitions[task])
      .flatMap(Object.values)
      .filter((r) => /^[\$<>]/.test(r))
      .map((r) => r.slice(1)),
  );
  exact(expected, [...fields]);
  for (const k of fields) {
    const v = expected[k];
    if (/^(min|max)/.test(k)) {
      if (!finite(v) || (/^(min|.*Recovery|.*P95)/.test(k) && v === 0)) fail('INVALID_THRESHOLD');
    } else if (/Digest$/.test(k)) {
      if (!digest(v)) fail('INVALID_DIGEST');
    } else if (k === 'revision') {
      if (!Number.isSafeInteger(v) || v < 1) fail('INVALID_REVISION');
    } else if (k === 'account') {
      if (typeof v !== 'string' || !/^\d{12}$/.test(v)) fail('INVALID_ACCOUNT');
    } else if (k === 'issuer') {
      if (
        typeof v !== 'string' ||
        !/^https:\/\/[A-Za-z0-9.-]+(?::[0-9]{1,5})?(?:\/[A-Za-z0-9_.~/-]*)?$/.test(v)
      )
        fail('INVALID_ISSUER');
    } else if (!identifier(v)) fail('INVALID_EXPECTATION');
  }
  if (task === 'IDP-09-050' && expected.version === expected.previousVersion)
    fail('ROTATION_VERSION_UNCHANGED');
  if (task === 'IDP-10-054' && expected.maxErrorBps > 10000) fail('INVALID_THRESHOLD');
  return expected;
}

function validateMeasurement(task, source, measurement, scope, expected) {
  if (!Object.hasOwn(definitions, task) || !Object.hasOwn(definitions[task], source))
    fail('UNKNOWN_SOURCE');
  const rules = definitions[task][source];
  exact(measurement, Object.keys(rules));
  expectations(task, expected);
  for (const [k, rule] of Object.entries(rules)) {
    const v = measurement[k],
      t = rule[0],
      key = rule.slice(1);
    const ok =
      t === '@'
        ? v === scope[key]
        : t === '$'
          ? v === expected[key]
          : t === '>'
            ? finite(v) && v >= expected[key]
            : t === '<'
              ? finite(v) && v <= expected[key]
              : rule === 'true'
                ? v === true
                : rule === '0'
                  ? v === 0
                  : rule === '+'
                    ? finite(v) && v > 0
                    : rule === 'tls'
                      ? ['TLSv1.2', 'TLSv1.3'].includes(v)
                      : false;
    if (!ok) fail('MEASUREMENT_REJECTED:' + k);
  }
  return true;
}

function validateObservation(task, source, receipt, scope, expected, now, maxAgeMs) {
  exact(receipt, [
    'schema',
    'mode',
    'taskId',
    'source',
    'scope',
    'observedAt',
    'measurement',
    'artifactSha256',
  ]);
  if (
    receipt.schema !== 'saplings-batch37-observation-v1' ||
    receipt.mode !== 'live' ||
    receipt.taskId !== task ||
    receipt.source !== source ||
    !digest(receipt.artifactSha256)
  )
    fail('INVALID_OBSERVATION');
  validateScope(receipt.scope);
  validateScope(scope);
  if (Object.keys(scope).some((k) => scope[k] !== receipt.scope[k])) fail('SCOPE_MISMATCH');
  const at = Date.parse(receipt.observedAt);
  if (
    typeof receipt.observedAt !== 'string' ||
    !Number.isFinite(at) ||
    new Date(at).toISOString() !== receipt.observedAt ||
    at > now ||
    now - at > maxAgeMs
  )
    fail('STALE_OBSERVATION');
  return validateMeasurement(task, source, receipt.measurement, scope, expected);
}
export {
  exact,
  identifier,
  digest,
  finite,
  validateScope,
  expectations,
  validateMeasurement,
  validateObservation,
};
