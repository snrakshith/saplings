import {OperationsPanel} from '../../components/OperationsPanel.tsx';
export function DeliveryWorkspace(){return <OperationsPanel title="Notification delivery" description="Configure services and provider references, enqueue rendered notifications and inspect persistent mock delivery receipts. No external messages are sent." operations={[
 {label:'Verify mock delivery receipt',path:'/pigeon/delivery/receipts/:id',method:'GET'},
 {label:'List services and jobs',path:'/pigeon/delivery',method:'GET'},
 {label:'Save or rotate service',path:'/pigeon/delivery/service',method:'POST',sample:{name:'Notifications',active:true,scopedTemplatesOnly:true,expectedRevision:0}},
 {label:'Save provider',path:'/pigeon/delivery/provider',method:'POST',sample:{serviceId:'',id:'mock-email',channel:'email',kind:'mock',credentialRef:'secret:fixture',active:true,simulation:true,failFirst:0,expectedRevision:0}},
 {label:'List service templates',path:'/pigeon/services/:id/templates',method:'GET'},
 {label:'Save service template',path:'/pigeon/services/:id/templates/save',method:'POST',sample:{key:'welcome',channel:'email',subject:'Welcome',body:'Hello {{name}}',active:true,expectedVersion:0}},
 {label:'Preview service template',path:'/pigeon/services/:id/templates/preview',method:'POST',sample:{key:'welcome',channel:'email',variables:{name:'Example'}}},
 {label:'Template revision history',path:'/pigeon/services/:id/templates/history',method:'POST',sample:{key:'welcome',channel:'email'}},
 {label:'Cancel queued notification',path:'/pigeon/delivery/cancel',method:'POST',sample:{id:''}},
 {label:'Retry failed notification',path:'/pigeon/delivery/retry',method:'POST',sample:{id:''}},
 {label:'Queue notification',path:'/pigeon/delivery/enqueue',method:'POST',sample:{serviceId:'',providerId:'mock-email',templateKey:'welcome',channel:'email',recipient:'example@example.invalid',variables:{name:'Example'},idempotencyKey:'welcome-001'}}
 ]}/>;}
