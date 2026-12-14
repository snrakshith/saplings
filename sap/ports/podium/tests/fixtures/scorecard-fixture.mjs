import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';

/** Test-only fixed keys. Never configure these keys on any deployed console. */
export function evidenceFixture(seed = 1) {
  const privateKey = createPrivateKey({
    key: Buffer.concat([
      Buffer.from('302e020100300506032b657004220420', 'hex'),
      Buffer.alloc(32, seed),
    ]),
    format: 'der',
    type: 'pkcs8',
  });
  const publicKey = createPublicKey(privateKey).export({ format: 'pem', type: 'spki' });
  return {
    publicKey,
    envelope(statement, artifact) {
      const signed = {
        project: statement.project,
        environment: statement.environment,
        commit: statement.commit,
        source: statement.source,
        context: statement.context,
        keyId: statement.keyId,
        observedAt: statement.observedAt,
        expiresAt: statement.expiresAt,
        artifactDigest: createHash('sha256').update(artifact).digest('hex'),
      };
      return {
        statement: signed,
        artifact,
        signature: sign(null, Buffer.from(JSON.stringify(signed)), privateKey).toString(
          'base64url',
        ),
      };
    },
  };
}
