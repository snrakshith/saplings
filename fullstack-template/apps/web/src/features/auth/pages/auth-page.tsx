import {useState} from 'react';
import {useForm} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import {loginSchema,registerSchema} from '@sapling/contracts';
import type {LoginInput,RegisterInput} from '@sapling/contracts';
import {Link,Navigate} from 'react-router-dom';
import {Layers3,ArrowRight,ShieldCheck,Activity,ChartNoAxesCombined} from 'lucide-react';
import {useAuth} from '../../../core/auth/auth-context';
import {Button} from '../../../shared/components/ui/button';
import {useDocumentTitle} from '../../../shared/hooks/use-document-title';

function LoginForm(){
 const {login}=useAuth();const [error,setError]=useState('');
 const form=useForm<LoginInput>({resolver:zodResolver(loginSchema),defaultValues:{email:'',password:''}});
 const submit=form.handleSubmit(async value=>{setError('');try{await login(value);}catch(err){setError(err instanceof Error?err.message:'Unable to sign in');}});
 return <form onSubmit={submit} noValidate><label>Email address<input type="email" autoComplete="email" placeholder="name@company.com" {...form.register('email')}/><small>{form.formState.errors.email?.message}</small></label><label>Password<input type="password" autoComplete="current-password" placeholder="Your password" {...form.register('password')}/><small>{form.formState.errors.password?.message}</small></label>{error&&<p role="alert" className="form-error">{error}</p>}<Button type="submit" disabled={form.formState.isSubmitting} className="auth-submit">{form.formState.isSubmitting?'Please wait...':'Sign in'} <ArrowRight size={16}/></Button></form>;
}
function RegisterForm(){
 const {register}=useAuth();const [error,setError]=useState('');
 const form=useForm<RegisterInput>({resolver:zodResolver(registerSchema),defaultValues:{name:'',email:'',password:''}});
 const submit=form.handleSubmit(async value=>{setError('');try{await register(value);}catch(err){setError(err instanceof Error?err.message:'Unable to register');}});
 return <form onSubmit={submit} noValidate><label>Full name<input autoComplete="name" placeholder="Your name" {...form.register('name')}/><small>{form.formState.errors.name?.message}</small></label><label>Email address<input type="email" autoComplete="email" placeholder="name@company.com" {...form.register('email')}/><small>{form.formState.errors.email?.message}</small></label><label>Password<input type="password" autoComplete="new-password" placeholder="At least 12 characters" {...form.register('password')}/><small>{form.formState.errors.password?.message}</small></label>{error&&<p role="alert" className="form-error">{error}</p>}<Button type="submit" disabled={form.formState.isSubmitting} className="auth-submit">{form.formState.isSubmitting?'Please wait...':'Create account'} <ArrowRight size={16}/></Button></form>;
}
export function AuthPage({mode}:{mode:'login'|'register'}){
 const {user}=useAuth();useDocumentTitle(mode==='login'?'Sign in':'Create account');
 if(user)return <Navigate to="/" replace/>;
 return <div className="auth-shell"><section className="auth-panel" aria-labelledby="auth-title"><div className="auth-logo"><Layers3 size={25}/> Sapling</div><div className="auth-card"><div className="eyebrow">WELCOME TO SAPLING</div><h1 id="auth-title">{mode==='login'?'Welcome back':'Start your workspace'}</h1><p>{mode==='login'?'Sign in to manage your workspace and projects.':'Create a secure workspace and start managing tasks.'}</p>
 {mode==='login'?<LoginForm/>:<RegisterForm/>}
 <div className="auth-switch">{mode==='login'?<>New here? <Link to="/register">Create an account</Link></>:<>Have an account? <Link to="/login">Sign in</Link></>}</div></div><p className="auth-foot">Protected with HttpOnly sessions and CSRF validation.</p></section>
 <section className="auth-art"><div className="auth-art-content"><div className="eyebrow">A BETTER STARTING POINT</div><h2>Build the product.<br/><span>Not the boilerplate.</span></h2><p>Production-oriented conventions for frontend, backend, security and operations—connected from day one.</p><div className="auth-perks"><div><ShieldCheck/> Security-first defaults</div><div><Activity/> Built-in observability hooks</div><div><ChartNoAxesCombined/> One connected full-stack workspace</div></div></div><div className="art-glow"/></section></div>;
}
