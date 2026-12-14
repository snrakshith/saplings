import {OperationsPanel} from '../../components/OperationsPanel.tsx';
export function DeliveryWorkspace(){return <OperationsPanel title="Notification delivery" description="Configure services and provider references, enqueue rendered notifications and inspect persistent mock delivery receipts. No external messages are sent." operations={[
 {label:'List services and jobs',path:'/pigeon/delivery',method:'GET'},
 {label:'Save or rotate service',path:'/pigeon/delivery/service',method:'POST',sample:{name:'Notifications',active:true,expectedRevision:0}},
 {label:'Save provider',path:'/pigeon/delivery/provider',method:'POST',sample:{serviceId:'',id:'mock-email',channel:'email',kind:'mock',credentialRef:'secret:fixture',active:true,expectedRevision:0}},
 {label:'Queue notification',path:'/pigeon/delivery/enqueue',method:'POST',sample:{serviceId:'',providerId:'mock-email',templateKey:'welcome',channel:'email',recipient:'example@example.invalid',variables:{name:'Example'},idempotencyKey:'welcome-001'}}
 ]}/>;}
