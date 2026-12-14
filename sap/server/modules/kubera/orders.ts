import {randomUUID} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import {validEmail} from '../../../shared/identity.ts';
import {jsonObject} from '../../../shared/validation.ts';
import type {Principal} from '../../../shared/identity.ts';
import type {IdentityRepository} from '../../identity/repository.ts';
import type {Transaction} from '../../db/transaction.ts';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';
type OrderInput={productId:string;quantity:number;customerEmail:string;idempotencyKey:string};
type Order=OrderInput&{id:string;amountMinor:number;currency:string;status:'pending'|'paid';createdAt:string};
type Stored=Order&{tenantId:string};
type Invoice={tenantId:string;id:string;orderId:string;amountMinor:number;currency:string;status:'open'|'paid';createdAt:string};
type Product={tenantId:string;id:string;active:boolean;priceMinor:number;currency:string};
type Outbox={tenantId:string;id:string;topic:'order.created'|'payment.succeeded';payload:{orderId:string;paymentId?:string};createdAt:string;publishedAt?:string};
export function orderInput(raw:unknown):OrderInput|null{
 if(!jsonObject(raw)||typeof raw.productId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw.productId)||typeof raw.quantity!=='number'||!Number.isInteger(raw.quantity)||raw.quantity<1||raw.quantity>100||!validEmail(raw.customerEmail)||typeof raw.idempotencyKey!=='string'||!/^[A-Za-z0-9_.:-]{8,160}$/.test(raw.idempotencyKey))return null;
 return {productId:raw.productId,quantity:raw.quantity,customerEmail:raw.customerEmail.trim().toLowerCase(),idempotencyKey:raw.idempotencyKey};
}
export function orderAmount(priceMinor:number,quantity:number){
 const total=priceMinor*quantity;if(!Number.isSafeInteger(total)||total<0||total>2147483647)throw new HttpError(422,'amount_overflow');return total;
}
const view=({id,productId,quantity,customerEmail,idempotencyKey,amountMinor,currency,status,createdAt}:Stored):Order=>({id,productId,quantity,customerEmail,idempotencyKey,amountMinor,currency,status,createdAt});
const invoiceView=({id,orderId,amountMinor,currency,status,createdAt}:Invoice)=>({id,orderId,amountMinor,currency,status,createdAt});
export class KuberaOrders{
 readonly orders:Collection<Stored>;readonly invoices:Collection<Invoice>;readonly products:Collection<Product>;readonly outbox:Collection<Outbox>;
 constructor(db:Db){this.orders=db.collection<Stored>('sap_kubera_orders');this.invoices=db.collection<Invoice>('sap_kubera_invoices');this.products=db.collection<Product>('sap_kubera_products');this.outbox=db.collection<Outbox>('sap_kubera_outbox');}
 async initialize(){await Promise.all([this.orders.createIndex({tenantId:1,idempotencyKey:1},{unique:true}),this.orders.createIndex({tenantId:1,id:1},{unique:true}),this.orders.createIndex({tenantId:1,createdAt:-1,id:1}),this.invoices.createIndex({tenantId:1,orderId:1},{unique:true}),this.invoices.createIndex({tenantId:1,createdAt:-1,id:1}),this.outbox.createIndex({tenantId:1,topic:1,'payload.orderId':1},{unique:true})]);}
 async list(tenantId:string){return (await this.orders.find({tenantId},transactionOptions()).sort({createdAt:-1,id:1}).limit(100).toArray()).map(view);}
 async listInvoices(tenantId:string){return (await this.invoices.find({tenantId},transactionOptions()).sort({createdAt:-1,id:1}).limit(100).toArray()).map(invoiceView);}
 async create(actor:Principal,input:OrderInput,transaction:Transaction,identity:IdentityRepository){
  const tenantId=actor.tenantId,filter={tenantId,idempotencyKey:input.idempotencyKey};
  const replay=(prior:Stored)=>{if(prior.productId!==input.productId||prior.quantity!==input.quantity||prior.customerEmail!==input.customerEmail)throw new HttpError(409,'idempotency_conflict');return {order:view(prior),replayed:true};};
  try{return await transaction(async()=>{
   const prior=await this.orders.findOne(filter,transactionOptions());if(prior)return replay(prior);
   const product=await this.products.findOne({tenantId,id:input.productId,active:true},transactionOptions());if(!product)throw new HttpError(404,'product_not_found');
   const amountMinor=orderAmount(product.priceMinor,input.quantity),createdAt=new Date().toISOString(),id=randomUUID();
   const row:Stored={tenantId,...input,id,amountMinor,currency:product.currency,status:'pending',createdAt};
   await this.orders.insertOne(row,transactionOptions());
   await this.invoices.insertOne({tenantId,id:randomUUID(),orderId:id,amountMinor,currency:row.currency,status:'open',createdAt},transactionOptions());
   await this.outbox.insertOne({tenantId,id:randomUUID(),topic:'order.created',payload:{orderId:id},createdAt},transactionOptions());
   await identity.record(actor,'kubera.order.create',id);
   return {order:view(row),replayed:false};
  });}catch(error){if(!(typeof error==='object'&&error!==null&&'code' in error&&error.code===11000))throw error;const prior=await this.orders.findOne(filter);if(prior)return replay(prior);throw new HttpError(409,'order_retry');}
 }
}
