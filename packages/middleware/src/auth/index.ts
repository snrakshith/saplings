export * from './guards.js';
export * from './gateway-assertion.js';
export {
  authenticate,
  type AuthenticationOptions,
  type CredentialVerifier,
} from './authenticate.js';
export {
  adoptVerifiedIdentity,
  clearVerifiedPrincipal,
  getVerifiedPrincipal,
  type VerifiedPrincipal,
  type VerifiedIdentity,
  type CredentialKind,
} from './principal.js';
export * from './policies.js';
