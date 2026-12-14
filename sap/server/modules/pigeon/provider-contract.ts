import {createHash} from 'node:crypto';
export type ProviderKind='smtp'|'aws-ses'|'aws-sns'|'msg91'|'mock';
export function simulatedEnvelope(kind:ProviderKind,channel:'email'|'sms',message:{recipient:string;subject:string;body:string}){
 if(kind!=='mock'&&(channel==='email')!==['smtp','aws-ses'].includes(kind))throw Error('provider_channel_conflict');
 const envelope=kind==='smtp'?{to:message.recipient,subject:message.subject,text:message.body}:kind==='aws-ses'?{Destination:{ToAddresses:[message.recipient]},Content:{Simple:{Subject:{Data:message.subject},Body:{Text:{Data:message.body}}}}}:kind==='aws-sns'?{PhoneNumber:message.recipient,Message:message.body}:kind==='msg91'?{mobiles:message.recipient,message:message.body}:{recipient:message.recipient,subject:message.subject,body:message.body};
 return {kind,channel,sha256:createHash('sha256').update(JSON.stringify(envelope)).digest('hex')};
}
