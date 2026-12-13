import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const required=['ui/package-lock.json','server/package-lock.json','server/domains/forma/package-lock.json','server/domains/lms/package-lock.json','server/domains/task-master/package-lock.json','server/domains/vaulta/package-lock.json','server/domains/web-builder/package-lock.json','server/domains/cms/apps/api/package-lock.json','server/domains/business-suite/pnpm-lock.yaml'];
const missing=required.filter(p=>!existsSync(path.join(root,p)));
console.log(JSON.stringify({required,missing,note:'Presence only; frozen installs and content freshness need separate verification'},null,2));
if(missing.length)process.exitCode=1;
