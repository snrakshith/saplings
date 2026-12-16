import {packageSnapshot} from './package-snapshot.ts';
import {readFileSync,lstatSync} from 'node:fs';
import {planExpansionProfile} from './expansion.ts';
import type {GeneratedFile} from './types.ts';
// Package manifest versions pinned from the source checkout; not a registry availability attestation.
const versions:Record<string,string>={adapters:'0.3.4',ai:'0.2.0',harbor:'0.18.0',kingsman:'0.17.4',middleware:'0.18.0',miner:'0.1.0',observability:'0.3.3','quality-node-diagnostics':'0.17.8',sdk:'0.19.4',utils:'0.1.0',security:'0.17.6',types:'1.0.0',uikit:'0.2.0','data-grid':'0.4.0','murphi-ui':'1.0.0','quality-browser-runtime':'0.18.0','murph-appui':'0.18.3',infra:'0.2.3'};
const root=new URL('../../../../../templates/',import.meta.url);
const oldPrefix=['platforms','podium','templates',''].join('/');
function read(path:string){
 if(path.length>240||!path.split('/').every(s=>/^[A-Za-z0-9_.-]{1,100}$/.test(s)&&s!=='.'&&s!=='..'))throw Error('Invalid template asset path');
 const u=new URL(path,root),st=lstatSync(u);if(!st.isFile()||st.size>65536)throw Error('Invalid template asset');
 return readFileSync(u,'utf8');
}
type Manifest={shared:Record<string,string[]>;categories:{id:string;files:string[]}[]};
export function createCatalog(){
 const manifestText=read('manifest.json'),manifest=JSON.parse(manifestText) as Manifest;
 const starter=JSON.parse(read('starter-assets.json')) as {schemaVersion:number;files:string[]};
 if(starter.schemaVersion!==1||!Array.isArray(starter.files)||starter.files.length>160)throw Error('Invalid starter manifest');
 const groups:Record<string,string[]>={'saas-category-templates':['templates/manifest.json'],'saas-category-shared':[...new Set(Object.values(manifest.shared).flat())].map(p=>'templates/_shared/'+p),'saas-starter-foundation':['tsconfig.base.json','scripts/check-starter-helm.sh','.github/workflows/devsecops.yml','tests/starter-category-runtime.test.mjs','tests/starter-sandbox-machine.test.mjs',...starter.files.map(p=>'templates/starter/'+p)]};
 for(const cat of manifest.categories)groups['category-'+cat.id]=cat.files.map(p=>'templates/'+cat.id+'/'+p);
 return {
  packages(){return packageSnapshot.map(({name,version,dependencies})=>({name,version,dependencies:dependencies as Record<string,string>}));},
  get(name:string){const key=name.replace(/^@saplings\//,'');if(!name.startsWith('@saplings/')||!Object.hasOwn(versions,key))throw Error('Unknown package');return {name,version:versions[key],exports:key==='sdk'?['.','./offline']:key==='uikit'?['.','./core']:key==='utils'?['.','./search','./search/timing']:['.']};},
  template(name:string):GeneratedFile[]{if(!Object.hasOwn(groups,name))throw Error('Unknown template');return groups[name].map(path=>{
   let content=read(path.startsWith('templates/')?path.slice(10):'_foundation/'+path).replaceAll(oldPrefix,'templates/');
   if(path==='templates/starter/backend/tsconfig.json'||path==='templates/starter/frontend/tsconfig.json')content=content.replace('../../../../../tsconfig.base.json','../../../tsconfig.base.json');
   if(path==='templates/starter/scripts/deploy-helm.sh')content=content.replace('../../../../../packages/infra/','../../../packages/infra/');
   if(path==='templates/starter/scripts/compose.mjs')content=content.replace("new URL('../../../../../',","new URL('../../../',");
   return {path,content};
  });},
  expansionPlan:planExpansionProfile
 };
}
export type Catalog=ReturnType<typeof createCatalog>;
