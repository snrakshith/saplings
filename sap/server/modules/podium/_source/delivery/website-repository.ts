import type {WebsiteStore} from '../flow/website-store.js';
import type {PostgresWebsiteRepository} from '../persistence/postgres/postgres-website-repository.js';
/** Both canonical repositories implement the same scoped HTTP and host operations.
 * Do not silently mix persistence backends. */
export type WebsiteRepository=WebsiteStore|PostgresWebsiteRepository;
