import {createContext,useCallback,useContext,useEffect,useMemo,useState} from 'react';
import type {ReactNode} from 'react';
import type {User,LoginInput,RegisterInput} from '@sapling/contracts';
import {api} from '../api/client';

type AuthContextValue={user:User|null;loading:boolean;login:(value:LoginInput)=>Promise<void>;register:(value:RegisterInput)=>Promise<void>;logout:()=>Promise<void>};
const AuthContext=createContext<AuthContextValue|undefined>(undefined);
export function AuthProvider({children}:{children:ReactNode}){
 const [user,setUser]=useState<User|null>(null);const [loading,setLoading]=useState(true);
 useEffect(()=>{let cancelled=false;api<{user:User}>('/auth/me').then(result=>{if(!cancelled)setUser(result.user);}).catch(()=>{}).finally(()=>{if(!cancelled)setLoading(false);});return()=>{cancelled=true;};},[]);
 const login=useCallback(async(value:LoginInput)=>{const result=await api<{user:User}>('/auth/login',{method:'POST',body:JSON.stringify(value)});setUser(result.user);},[]);
 const register=useCallback(async(value:RegisterInput)=>{const result=await api<{user:User}>('/auth/register',{method:'POST',body:JSON.stringify(value)});setUser(result.user);},[]);
 const logout=useCallback(async()=>{await api('/auth/logout',{method:'POST'});setUser(null);},[]);
 const state=useMemo(()=>({user,loading,login,register,logout}),[user,loading,login,register,logout]);
 return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}
export function useAuth(){const value=useContext(AuthContext);if(!value)throw new Error('useAuth must be inside AuthProvider');return value;}
