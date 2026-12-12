import {config} from 'dotenv';
import {fileURLToPath} from 'node:url';
// Resolve from the product root in both src and dist; externally supplied variables win.
config({path:fileURLToPath(new URL('../../../.env',import.meta.url))});
