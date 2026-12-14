import {validName} from './validation.ts';
/** Fixed actions cannot be rewritten into another endpoint. A placeholder may
 * substitute exactly one scoped resource identifier, never another route. */
export function operationEndpoint(template:string,path:string):boolean{
 if(!template.startsWith('/')||!path.startsWith('/')||path.startsWith('//')||/[\\#\x00-\x20]/.test(path)||path.includes('..'))return false;
 const [expected,query,...extra]=template.split('?'),[actual,value,...rest]=path.split('?');
 if(extra.length||rest.length||query!==value)return false;
 const wanted=expected.split('/'),given=actual.split('/');
 return wanted.length===given.length&&wanted.every((part,i)=>part===':id'?validName(given[i])&&!given[i].includes('..'):part===given[i]);
}
