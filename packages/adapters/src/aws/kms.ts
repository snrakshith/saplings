export interface KmsTransport {
  encrypt(input: {
    KeyId: string;
    Plaintext: Uint8Array;
    EncryptionContext: Record<string, string>;
    EncryptionAlgorithm: 'SYMMETRIC_DEFAULT';
  }): Promise<{ CiphertextBlob?: Uint8Array }>;
  decrypt(input: {
    KeyId: string;
    CiphertextBlob: Uint8Array;
    EncryptionContext: Record<string, string>;
    EncryptionAlgorithm: 'SYMMETRIC_DEFAULT';
  }): Promise<{ Plaintext?: Uint8Array }>;
}

/** Use a trusted tenant and purpose resolved by the host, never by untrusted request data. */
export function createKmsCipher(client: KmsTransport, keyId: string) {
  if (!keyId || keyId.length > 2048) throw new Error('Invalid KMS key');
  function context(tenantId: string, purpose: string) {
    if (
      typeof tenantId !== 'string' ||
      !tenantId ||
      tenantId.length > 256 ||
      typeof purpose !== 'string' ||
      !/^[a-zA-Z0-9_.-]{1,128}$/.test(purpose)
    )
      throw new Error('Invalid encryption context');
    return { tenantId, purpose };
  }
  return {
    async encrypt(tenantId: string, purpose: string, data: Uint8Array): Promise<Uint8Array> {
      const encryptionContext = context(tenantId, purpose);
      if (!(data instanceof Uint8Array) || data.byteLength < 1 || data.byteLength > 4096)
        throw new Error('Invalid KMS plaintext length');
      const result = await client.encrypt({
        KeyId: keyId,
        Plaintext: new Uint8Array(data),
        EncryptionContext: encryptionContext,
        EncryptionAlgorithm: 'SYMMETRIC_DEFAULT',
      });
      if (!(result.CiphertextBlob instanceof Uint8Array) || !result.CiphertextBlob.byteLength)
        throw new Error('KMS returned no ciphertext');
      return new Uint8Array(result.CiphertextBlob);
    },
    async decrypt(tenantId: string, purpose: string, data: Uint8Array): Promise<Uint8Array> {
      const encryptionContext = context(tenantId, purpose);
      if (!(data instanceof Uint8Array) || data.byteLength < 1 || data.byteLength > 6144)
        throw new Error('Invalid KMS ciphertext length');
      const result = await client.decrypt({
        KeyId: keyId,
        CiphertextBlob: new Uint8Array(data),
        EncryptionContext: encryptionContext,
        EncryptionAlgorithm: 'SYMMETRIC_DEFAULT',
      });
      if (
        !(result.Plaintext instanceof Uint8Array) ||
        result.Plaintext.byteLength < 1 ||
        result.Plaintext.byteLength > 4096
      )
        throw new Error('KMS returned invalid plaintext');
      return new Uint8Array(result.Plaintext);
    },
  };
}
