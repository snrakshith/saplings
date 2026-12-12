import type {RuntimeDriver} from './runtime-worker.js';
import type {RuntimeOperation} from '../../shared/runtime-operations.js';
import {runtimeProviderKey} from './runtime-provider-key.js';
/** Route only through explicitly configured provider types, never fall through to another provider after a write. */
export function runtimeDriverRouter(drivers:Readonly<Record<string,RuntimeDriver>>):RuntimeDriver{
 const configured=new Map(Object.entries(drivers));
 function pick(operation:RuntimeOperation){
  return configured.get(runtimeProviderKey(operation));
 }
 return {
  async authorize(scope,operation){return await pick(operation)?.authorize(scope,operation)??false;},
  async execute(input){return await pick(input.operation)?.execute(input)??'rejected-before-write';},
  async observe(input){return await pick(input.operation)?.observe(input)??'unknown';},
 };
}
