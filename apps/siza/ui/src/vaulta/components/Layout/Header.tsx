import {useState} from 'react';
import {FiBell,FiSearch,FiUser} from 'react-icons/fi';
import {useNavigate} from 'react-router-dom';
import {useAuth} from '../../contexts/AuthContext';
import {HeaderActions} from '../../../common/layout/slots';
export const Header=()=>{
 const {user,logout}=useAuth(),navigate=useNavigate(),[query,setQuery]=useState('');
 return <HeaderActions>
  <form onSubmit={e=>{e.preventDefault();navigate('/search'+(query.trim()?'?q='+encodeURIComponent(query.trim()):''));}} style={{display:'flex',alignItems:'center',gap:6}}><input aria-label="Search files and folders" placeholder="Search files and folders..." value={query} onChange={e=>setQuery(e.target.value)}/><button type="submit" className="siza-shell-button" aria-label="Open file search"><FiSearch/></button></form>
  <button className="siza-shell-button" type="button" aria-label="Document notifications" title="Document notifications"><FiBell/></button>
  <button className="siza-shell-button" type="button" onClick={logout} title="Sign out of Vaulta"><FiUser/> {user?.fullName||user?.username||'User'} · Sign out</button>
 </HeaderActions>;
};
