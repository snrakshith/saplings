import { defineSaplingConfig } from '@saplings/sdk';
import { backendQualityProfile } from './legacy-backend-suites.ts';

// Compatibility sample for legacy SDK quality consumers; prefer fullstack-quality-profile.ts.
export default defineSaplingConfig({
  app: { id: 'saplings-starter', environment: 'development' },
  quality: backendQualityProfile(),
});
