const {createHash}=require('node:crypto');
const MAX_BYTES=256*1024;
function attachment(input){
 if(!input||typeof input.filename!=='string'||!/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,119}$/.test(input.filename)||input.filename.endsWith('.')||typeof input.contentBase64!=='string'||input.contentBase64.length>Math.ceil(MAX_BYTES/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(input.contentBase64))throw Error('invalid_attachment');
 const bytes=Buffer.from(input.contentBase64,'base64');
 if(!bytes.length||bytes.length>MAX_BYTES||bytes.toString('base64')!==input.contentBase64)throw Error('invalid_attachment');
 const ext=input.filename.split('.').pop().toLowerCase();
 const png=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 const jpeg=bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes[bytes.length-2]===255&&bytes[bytes.length-1]===217;
 let valid=false;
 if(input.mime==='image/png'&&ext==='png')valid=png;
 if(input.mime==='image/jpeg'&&['jpg','jpeg'].includes(ext))valid=jpeg;
 if(input.mime==='text/plain'&&ext==='txt'){try{const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);valid=!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text);}catch{}}
 if(!valid)throw Error('attachment_type_mismatch');
 return {bytes:bytes.length,digest:createHash('sha256').update(bytes).digest('hex')};
}
module.exports={attachment,MAX_BYTES};
