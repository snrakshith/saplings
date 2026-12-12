import type {RuntimeDriver} from './runtime-worker.js';
import type {RuntimeOperation,RuntimeScope} from '../../shared/runtime-operations.js';
/** Route only through explicitly configured provider types, never fall through to another provider after a write. */
export function runtimeDriverRouter(drivers:Readonly<Record<string,RuntimeDriver>>):RuntimeDriver{
 const configured=new Map(Object.entries(drivers));
 function pick(operation:RuntimeOperation){
  const p=operation.plan;
  const key=p.kind==='container'?'container:'+String(p.spec.target):p.kind==='database'?'database:'+String(p.spec.engine):p.kind==='mobile'?'mobile:'+String(p.spec.releaseKind):p.kind;
  return configured.get(key);
 }
 return {
  async authorize(scope,operation){return await pick(operation)?.authorize(scope,operation)??false;},
  async execute(input){return await pick(input.operation)?.execute(input)??'rejected-before-write';},
  async observe(input){return await pick(input.operation)?.observe(input)??'unknown';},
 };
}
