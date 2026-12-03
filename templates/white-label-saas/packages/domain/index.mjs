import { normalizeCustomDomain } from '@saplings/sdk/branding';
import { validate } from './validate.mjs';

export const title = 'Custom domain and branding draft';
export const fields = [
  {
    key: 'brand',
    label: 'Brand',
    type: 'text',
    sample: 'Acme',
  },
  {
    key: 'domain',
    label: 'Custom domain',
    type: 'text',
    sample: 'Portal.Example.com',
  },
  {
    key: 'color',
    label: 'Primary color',
    type: 'text',
    sample: '#1455AA',
  },
];
export const sample = {
  brand: 'Acme',
  domain: 'Portal.Example.com',
  color: '#1455AA',
};
export const metered = false;

export function prepare(value) {
  const input = validate(fields, value);
  const domain = normalizeCustomDomain(input.domain);
  if (!/^#[0-9a-fA-F]{6}$/.test(input.color)) throw Error('Invalid color');
  return {
    brand: input.brand,
    domain,
    color: input.color.toLowerCase(),
    status: 'draft',
    verified: false,
  };
}

/** Owner-managed lifecycle; never implies external payment, approval, or domain verification. */
export const transitions = {
  "draft": [
    "archived"
  ]
};
