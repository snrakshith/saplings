import type { PluginManifest } from './index.js';

export interface SignedPluginArtifact {
  manifest: PluginManifest;
  sha256: string;
  signature: Uint8Array;
}

/** Verify a trusted publisher's Ed25519 signature over manifest and exact artifact digest. */
export async function verifyPluginArtifact(
  artifact: Uint8Array,
  signed: SignedPluginArtifact,
  publicKey: CryptoKey,
): Promise<boolean> {
  const { id, apiVersion, permissions } = signed.manifest;
  if (
    !/^[a-z][a-z0-9.-]{0,127}$/.test(id) ||
    apiVersion !== 1 ||
    !Array.isArray(permissions) ||
    permissions.length > 64 ||
    permissions.some((permission) => !/^[a-z][a-z0-9.-]{0,127}$/.test(permission)) ||
    new Set(permissions).size !== permissions.length ||
    !/^[a-f0-9]{64}$/.test(signed.sha256) ||
    !(artifact instanceof Uint8Array) ||
    artifact.byteLength < 1 ||
    artifact.byteLength > 16 * 1024 * 1024 ||
    signed.signature.byteLength !== 64
  )
    return false;
  const expectedDigest = signed.sha256;
  const signature = new Uint8Array(signed.signature);
  const canonicalPermissions = [...permissions].sort();
  const digest = Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(artifact))),
    (byte) => byte.toString(16).padStart(2, '0'),
  ).join('');
  if (digest !== expectedDigest) return false;
  const message = new TextEncoder().encode(
    JSON.stringify(['saplings-plugin-v1', id, apiVersion, canonicalPermissions, digest]),
  );
  return crypto.subtle.verify('Ed25519', publicKey, signature, message);
}
