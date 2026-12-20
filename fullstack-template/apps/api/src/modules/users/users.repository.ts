import {UserModel} from '../../infrastructure/database/mongodb/models.js';
import type {User} from '@sapling/contracts';
export async function findUserByEmail(email:string) {return UserModel.findOne({email}).select('+passwordHash');}
export async function findUserById(id:string) {return UserModel.findById(id);}
export async function createUser(value:{name:string;email:string;passwordHash:string;tenantId:string}) {
  return UserModel.create({...value,role:'owner'});
}
export function publicUser(value:{_id:unknown;name:string;email:string;tenantId:string;role:string}):User {
  return {id:String(value._id),name:value.name,email:value.email,tenantId:value.tenantId,role:value.role as User['role']};
}
