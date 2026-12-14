import {OperationsPanel} from '../../components/OperationsPanel.tsx';
export function RealmsWorkspace(){return <OperationsPanel title="Realm and group directory" description="Link existing SAP identities to scoped realms and nested groups. Realm policies are directory metadata; the shared identity provider remains authoritative." operations={[
 {label:'List realms',path:'/kingsman/realms',method:'GET'},
 {label:'Save realm',path:'/kingsman/realms',method:'POST',sample:{name:'Engineering',description:'',contactEmail:'admin@example.invalid',status:'active',expectedRevision:0,settings:{passwordPolicy:{minLength:12,requireNumbers:true,requireSymbols:true},session:{tokenTTLMinutes:60}}}},
 {label:'Load realm directory',path:'/kingsman/realms/:id',method:'GET'},
 {label:'Save realm group',path:'/kingsman/realms/:id/group',method:'POST',sample:{name:'Developers',description:'',parentGroupId:null,expectedRevision:0}},
 {label:'Link realm user',path:'/kingsman/realms/:id/user',method:'POST',sample:{userId:'',status:'active',profile:{},groups:[],expectedRevision:0}}
 ]}/>;}
