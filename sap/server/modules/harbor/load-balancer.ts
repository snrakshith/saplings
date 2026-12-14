import {createHash} from 'node:crypto';
import type {Target,Algorithm} from '../../../shared/harbor.ts';
import {HttpError} from '../../app/errors.ts';
/** Source algorithms, with route-local state, deterministic weights and no unhealthy fallback. */
export class LoadBalancer{
 readonly positions=new Map<string,number>();readonly connections=new Map<string,number>();
 private key(scope:string,binding:string){return scope+'|'+binding;}
 select(scope:string,targets:Target[],algorithm:Algorithm,ip:string){
 if(!targets.length)throw new HttpError(503,'gateway_no_healthy_target');
 if(this.positions.size>2000)this.positions.clear();
 let chosen:Target;
 if(algorithm==='least-connections')chosen=[...targets].sort((a,b)=>(this.connections.get(this.key(scope,a.binding))??0)-(this.connections.get(this.key(scope,b.binding))??0))[0];
 else if(algorithm==='ip-hash')chosen=targets[createHash('sha256').update(ip).digest().readUInt32BE(0)%targets.length];
 else{const weighted=algorithm==='weighted-round-robin',total=weighted?targets.reduce((n,t)=>n+t.weight,0):targets.length;let pos=(this.positions.get(scope)??0)%total;this.positions.set(scope,(pos+1)%total);chosen=targets[0];for(const t of targets){const weight=weighted?t.weight:1;if(pos<weight){chosen=t;break;}pos-=weight;}}
 const key=this.key(scope,chosen.binding);this.connections.set(key,(this.connections.get(key)??0)+1);let released=false;return {target:chosen,release:()=>{if(released)return;released=true;const n=(this.connections.get(key)??1)-1;if(n<=0)this.connections.delete(key);else this.connections.set(key,n);}};
 }
}
