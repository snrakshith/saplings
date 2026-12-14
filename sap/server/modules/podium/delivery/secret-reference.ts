export function validSecretReference(value:unknown):value is string{
 return typeof value==='string'&&/^secret:[a-zA-Z0-9][a-zA-Z0-9/_.-]{0,200}$/.test(value)&&value.slice(7).split('/').every(p=>p!=='.'&&p!=='..'&&p!=='');
}
