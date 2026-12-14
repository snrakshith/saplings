import type {RuntimeOperation} from '../../shared/runtime-operations.js';
/** Single route key for dispatch and independent observation; no fallback between providers. */
export function runtimeProviderKey(operation:RuntimeOperation){
 const p=operation.plan;
 return p.kind==='container'?'container:'+String(p.spec.target):p.kind==='database'?'database:'+String(p.spec.engine):p.kind==='mobile'?'mobile:'+String(p.spec.releaseKind):p.kind;
}
