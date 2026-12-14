export function reviewedWizardBinding(
  entry: unknown,
  template: string,
  version: string,
  releasePlan: unknown,
): { templateDigest: string; reviewSha256: string };
export function canonicalWizardDigest(releasePlan: unknown): string;
