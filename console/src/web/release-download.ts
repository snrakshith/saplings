/** Verify the downloaded bytes against the independently registered archive identity. */
export async function verifiedReleaseBytes(artifact : {base64:string;sha256:string}, expectedArtifactId : string | null, digest : (bytes:Uint8Array)=>Promise<string>) {
  if (typeof artifact.base64 !== 'string' || artifact.base64.length > 32 * 1024 * 1024 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(artifact.base64) || artifact.base64.length % 4 !== 0 ||
      !/^[a-f0-9]{64}$/.test(artifact.sha256) ||
      (expectedArtifactId !== null && expectedArtifactId !== 'sha256:' + artifact.sha256))
    throw Error('Source archive integrity mismatch.');
  const bytes = Uint8Array.from(atob(artifact.base64), value => value.charCodeAt(0));
  if (await digest(bytes) !== artifact.sha256) throw Error('Source archive integrity mismatch.');
  return bytes;
}
