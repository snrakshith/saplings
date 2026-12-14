export function safeProxyPath(url){
 if(typeof url!=='string'||!url.startsWith('/'))return false;
 const path=url.split('?')[0];
 try {
  const decoded=decodeURIComponent(path);
  return !/[\\\x00-\x1f\x7f]/.test(decoded)&&!/%(?:2f|5c|25)/i.test(path)&&!decoded.split('/').some(x=>x==='.'||x==='..');
 }catch{return false;}
}
export function readiness({expected,running,probes,uiBuilt}){
 const absent=expected.filter(id=>!running.includes(id));
 const failed=Object.entries(probes).filter(([,ok])=>ok!==true).map(([id])=>id);
 return {ready:uiBuilt&&absent.length===0&&failed.length===0,absent,failed,uiBuilt};
}
export function scopedEnvironment(env,domain,keys){
 const result={...env};
 const prefix='SIZA_'+domain.replaceAll('-','_').toUpperCase()+'_';
 for(const key of keys){
  delete result[key];
  if(env[prefix+key]!==undefined)result[key]=env[prefix+key];
  for(const inherited of Object.keys(result))if(inherited.startsWith('SIZA_')&&inherited.endsWith('_'+key))delete result[inherited];
 }
 for(const key of Object.keys(result)){
  if(domain!=='business-suite'&&(key.startsWith('SIZA_IDENTITY_')||key==='SIZA_ALLOW_LOCAL_IDENTITY'||key.startsWith('SIZA_BILLING_')))delete result[key];
  if(domain!=='business-suite'&&key.startsWith('SIZA_EVENT_KEY_')&&key!=='SIZA_EVENT_KEY_'+domain.toUpperCase())delete result[key];
 }
 return result;
}
