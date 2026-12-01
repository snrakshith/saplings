import { getOAuthProtectedResourceMetadataUrl } from '@modelcontextprotocol/server';
import type { McpDiscoveryOptions } from '../types.js';

function httpsUrl(value: string) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.search)
    throw new Error('Expected an absolute HTTPS URL without credentials, query or fragment');
  return url;
}

/** Public metadata uses host configuration even behind a reverse proxy. */
export function resourceDiscovery(options: McpDiscoveryOptions) {
  const resource = httpsUrl(options.resourceUrl);
  httpsUrl(options.issuerUrl);
  const url = new URL(getOAuthProtectedResourceMetadataUrl(resource));
  return {
    path: url.pathname,
    challenge: 'Bearer resource_metadata="' + url.href + '", scope="saplings:mcp"',
    metadata: {
      resource: resource.href,
      authorization_servers: [options.issuerUrl],
      scopes_supported: ['saplings:mcp'],
      bearer_methods_supported: ['header'],
    },
  };
}
