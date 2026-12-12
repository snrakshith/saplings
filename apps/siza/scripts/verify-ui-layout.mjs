import {execFileSync} from 'node:child_process';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../',import.meta.url));
const {baseline,moves,retired}=JSON.parse(readFileSync(path.join(root,'docs/ui-source-moves.json'),'utf8'));
const exact=process.argv.includes('--exact');
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:16*1024*1024});
const old=git('ls-tree','-r',baseline,'--','ui/domains').trim().split('\n').map(line=>{const [meta,name]=line.split('\t');return {sha:meta.split(' ')[2],name:name.replace(/^apps\/siza\//,'')};});
assert.equal(old.length,moves.length+retired.length,'baseline inventory count');
assert.equal(new Set([...moves,...retired].map(m=>m.from)).size,old.length,'unique original paths');
assert.equal(new Set(moves.map(m=>m.to)).size,moves.length,'unique destinations');
const baselineMap=new Map(old.map(x=>[x.name,x.sha]));
const walk=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]);
for(const m of moves){assert.equal(baselineMap.get(m.from),m.sha,m.from);assert.ok(existsSync(path.join(root,m.to)),m.to);if(exact&&!m.adapted)assert.equal(git('hash-object',path.join(root,m.to)).trim(),m.sha,m.to);}
for(const m of retired){assert.equal(baselineMap.get(m.from),m.sha,m.from);assert.ok(m.reason,'explicit retirement reason');assert.ok(!existsSync(path.join(root,m.from)),'retired source remains: '+m.from);}
assert.ok(!existsSync(path.join(root,'docs/ui-standalone-reference')),'redundant historical archive remains');
assert.ok(!existsSync(path.join(root,'ui/domains')),'standalone UI tree remains');
const src=walk(path.join(root,'ui/src'));
assert.deepEqual(src.filter(p=>/[/\\](?:package(?:-lock)?\.json|index\.html|(?:vite|tsconfig|tailwind|postcss)\.config\.[^/\\]+)$/.test(p)),[],'nested standalone configurations');
const roots=src.filter(p=>/\.[jt]sx?$/.test(p)&&/\bcreateRoot\s*\(/.test(readFileSync(p,'utf8')));
assert.deepEqual(roots,[path.join(root,'ui/src/main.tsx')],'one React mount');
for(const p of src.filter(p=>/\.[jt]sx?$/.test(p))){const c=readFileSync(p,'utf8');for(const match of c.matchAll(/(?:from\s*|import\s*(?:\(\s*)?|require\s*\(\s*)['"]([^'"]+)['"]/g)){const spec=match[1];if(!spec.startsWith('.'))continue;const target=path.resolve(path.dirname(p),spec);const candidates=[target,...['.ts','.tsx','.js','.jsx','.mjs','.json','.css','.svg'].map(e=>target+e),...['index.ts','index.tsx','index.js','index.jsx'].map(e=>path.join(target,e))];assert.ok(candidates.some(x=>existsSync(x)),p+': '+spec);}}
console.log(JSON.stringify({baseline,originalFiles:moves.length+retired.length,trackedMoves:moves.length,intentionallyRetired:retired.length,exact,rootCount:roots.length,missing:0},null,2));
