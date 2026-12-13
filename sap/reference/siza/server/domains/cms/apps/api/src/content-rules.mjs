export function validateContent(fields,data){
 if(!fields||!data||typeof data!=='object'||Array.isArray(data))throw Error('Invalid content');
 for(const [key,f] of Object.entries(fields)){
  const v=Object.hasOwn(data,key)?data[key]:undefined;
  if(v===undefined||v===null||v===''){if(f.required)throw Error('Missing '+key);continue;}
  if(['text','richtext'].includes(f.type)&&(typeof v!=='string'||v.length>(f.maxLength??50000)))throw Error('Invalid '+key);
  if(f.type==='number'&&(typeof v!=='number'||!Number.isFinite(v)||v<(f.min??-Infinity)||v>(f.max??Infinity)))throw Error('Invalid '+key);
  if(f.type==='boolean'&&typeof v!=='boolean')throw Error('Invalid '+key);
  if(f.type==='date'&&(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v))throw Error('Invalid '+key);
  if(['relation','media'].includes(f.type)&&(typeof v!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v)))throw Error('Invalid '+key);
  if(f.type==='component'){if(typeof v!=='object'||Array.isArray(v))throw Error('Invalid '+key);validateContent(f.fields,v);}
 }
 for(const k of Object.keys(data))if(!Object.hasOwn(fields,k))throw Error('Unknown '+k);
}
export function canPublish(status,approvedVersion,version){return ['approved','scheduled'].includes(status)&&approvedVersion===version;}
export function publicEntry(row){return {id:row.id,model:row.model,locale:row.locale,data:row.publishedData,seo:row.publishedSeo??{},translationKey:row.translationKey??null,version:row.publishedVersion,publishedAt:row.publishedAt};}

export function validateSeo(seo){
 if(!seo||typeof seo!=='object'||Array.isArray(seo)||Object.keys(seo).some(k=>!['title','description','canonical','noIndex'].includes(k)))throw Error('invalid_seo');
 for(const [key,max] of [['title',70],['description',200],['canonical',2048]])if(seo[key]!==undefined&&(typeof seo[key]!=='string'||seo[key].length>max||/[\x00-\x1f\x7f]/.test(seo[key])))throw Error('invalid_seo');
 if(seo.noIndex!==undefined&&typeof seo.noIndex!=='boolean')throw Error('invalid_seo');
 if(seo.canonical){const url=new URL(seo.canonical);if(url.protocol!=='https:'||url.username||url.password||url.hash)throw Error('invalid_canonical');}
}
