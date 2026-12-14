import {OperationsPanel} from '../../components/OperationsPanel.tsx';
export function CommerceWorkspace(){const base='/kubera/commerce',p=(label:string,action:string,sample:Record<string,unknown>)=>({label,path:base+'/'+action,method:'POST' as const,sample});return <OperationsPanel title="Commerce operations" description="Local settlement, ledger reconciliation, entitlements, licenses, affiliates, subscriptions and billing receipts. Simulation is disabled in production; no actual money is moved." operations={[
 {label:'Load commerce inventory',path:base,method:'GET'},
 p('Simulate settlement','settle',{orderId:''}),p('Reconcile ledger','reconcile',{}),
 p('Issue license','license',{orderId:'',expiresAt:null}),p('Verify license','verify-license',{token:''}),p('Revoke license','revoke-license',{id:''}),
 p('Bind product workflow','project-binding',{productId:'',projectId:'demo',environment:'development',gatewayProjectId:'',serviceId:'',providerId:'email',templateKey:'receipt',configName:'checkout',active:true,expectedRevision:0}),
 p('Create affiliate','affiliate',{code:'partner-one',name:'Partner',email:'partner@example.invalid',commissionBps:500}),
 p('Create subscription','subscription',{productId:'',customerEmail:'customer@example.invalid',interval:'month',billingMode:'flat',automatic:false}),
 p('Cancel subscription','cancel-subscription',{id:'',revision:1}),p('Record usage','usage',{id:'usage-001',subscriptionId:'',units:1}),p('Bill due subscription','bill',{id:''})
 ]}/>;}
