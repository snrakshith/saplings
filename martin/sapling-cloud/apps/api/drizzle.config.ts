import {defineConfig} from 'drizzle-kit';
import {config} from 'dotenv';
import {fileURLToPath} from 'node:url';
config({path:fileURLToPath(new URL('../../.env',import.meta.url))});
export default defineConfig({schema:'./src/schema.ts',out:'./drizzle',dialect:'postgresql',dbCredentials:{url:process.env.DATABASE_URL!}});
