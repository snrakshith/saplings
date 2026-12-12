import {createServer,type IncomingMessage,type ServerResponse} from 'node:http';
import {ingestGithubStaticPush,ingestGithubMergedPreview,ingestGithubPreviewLifecycle,type GithubSourceBinding} from './github-static-source.js';
import type {WebsiteScope,WebsiteRelease,WebsitePlan,WebsitePreview} from '../../shared/website-delivery.js';
type Binding={id:string;secret:string;source:GithubSourceBinding};
type Request=(scope:WebsiteScope,actor:string,idem:string,plan:WebsitePlan)=>WebsiteRelease|Promise<WebsiteRelease>;
/** Dedicated webhook receiver. Host TLS ingress and rate limiting are required; no console session bypass. */
export function createGithubWebhookServer(bindings:readonly Binding[],authorize:(binding:GithubSourceBinding)=>Promise<boolean>,request:Request,retire?:(scope:WebsiteScope,preview:string,repository:string)=>WebsitePreview|Promise<WebsitePreview>,observe?:(scope:WebsiteScope,preview:string,repository:string,state:'open'|'closed',at:number)=>WebsitePreview|Promise<WebsitePreview>){
 if(!bindings.length||bindings.length>100)throw Error('Invalid webhook binding count.');
 const map=new Map<string,Binding>();
 for(const b of bindings){
  if(!/^[a-zA-Z0-9_-]{16,80}$/.test(b.id)||typeof b.secret!=='string'||b.secret.length<32||b.secret.length>256||map.has(b.id))throw Error('Invalid webhook binding.');
  map.set(b.id,structuredClone(b));
 }
 let active=0;
 async function handle(req:IncomingMessage,res:ServerResponse){
  res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');
  const reply=(code:number,body:unknown)=>{res.statusCode=code;res.end(JSON.stringify(body));};
  if(req.method!=='POST')return reply(405,{error:'Method not allowed'});
  const m=/^\/github\/([a-zA-Z0-9_-]{16,80})$/.exec(req.url??''),b=m&&map.get(m[1]!);
  if(!b)return reply(404,{error:'Not found'});
  if(!['push','pull_request'].includes(String(req.headers['x-github-event']))||req.headers['content-encoding']!==undefined||req.headers['content-type']?.split(';')[0]!=='application/json'||typeof req.headers['x-hub-signature-256']!=='string')return reply(400,{error:'Unsupported webhook'});
  const length=Number(req.headers['content-length']??0);
  if(!Number.isSafeInteger(length)||length<0||length>1048576)return reply(413,{error:'Payload too large'});
  if(active>=16)return reply(503,{error:'Receiver busy'});
  active++;
  try{
   const chunks:Buffer[]=[];let size=0;
   for await(const chunk of req){const bytes=Buffer.from(chunk);size+=bytes.length;if(size>1048576){req.destroy();return;}chunks.push(bytes);}
   const signed={body:Buffer.concat(chunks),signature:req.headers['x-hub-signature-256'],secret:b.secret,binding:b.source,authorize};
   if(req.headers['x-github-event']==='pull_request'){
    if(!retire)return reply(503,{error:'Preview retirement not configured'});
    const result=observe?await ingestGithubPreviewLifecycle({...signed,retire,observe}):await ingestGithubMergedPreview({...signed,retire});
    return reply(202,result?{preview:result.preview,retired:result.retired}:{ignored:true});
   }
   const result=await ingestGithubStaticPush({...signed,request});
   reply(202,{id:result.id,status:result.status});
  }catch{if(!res.destroyed)reply(403,{error:'Webhook rejected or unavailable'});}
  finally{active--;}
 }
 const server=createServer((req,res)=>{void handle(req,res);});
 server.headersTimeout=10000;server.requestTimeout=15000;server.setTimeout(20000,s=>s.destroy());
 return server;
}
