import {randomUUID} from 'node:crypto';
import bcrypt from 'bcryptjs';
import type {LoginInput,RegisterInput} from '@sapling/contracts';
import {HttpError} from '../../core/errors/http-error.js';
import {createUser,findUserByEmail,publicUser} from './users.repository.js';

export async function registerUser(input:RegisterInput) {
  const existing=await findUserByEmail(input.email);
  if(existing) throw new HttpError(409,'This email is already registered','email_taken');
  const passwordHash=await bcrypt.hash(input.password,12);
  try {const created=await createUser({...input,passwordHash,tenantId:randomUUID()});return publicUser(created);}
  catch(error){if((error as {code?:number}).code===11000)throw new HttpError(409,'This email is already registered','email_taken');throw error;}
}
export async function loginUser(input:LoginInput){
  const existing=await findUserByEmail(input.email.toLowerCase());
  const valid=existing && await bcrypt.compare(input.password,existing.passwordHash as string);
  if(!valid || !existing) throw new HttpError(401,'Invalid email or password','invalid_credentials');
  return publicUser(existing);
}
