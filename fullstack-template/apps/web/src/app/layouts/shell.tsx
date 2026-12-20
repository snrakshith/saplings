import type {ReactNode} from 'react';
import {NavLink,useNavigate} from 'react-router-dom';
import {Activity,CheckSquare,LayoutDashboard,Settings,LogOut,Layers3,Moon,Sun} from 'lucide-react';
import {useAuth} from '../../core/auth/auth-context';
import {useTheme} from '../../core/theme/theme';
import {useLocale} from '../../core/i18n/locale';
import {features} from '../../core/flags/features';
import {Button} from '../../shared/components/ui/button';

export function Shell({children}:{children:ReactNode}){
 const {user,logout}=useAuth();const {theme,toggle}=useTheme();const {locale,setLocale,t}=useLocale();const navigate=useNavigate();
 const links=[{to:'/',label:t('overview'),Icon:LayoutDashboard},{to:'/tasks',label:t('tasks'),Icon:CheckSquare},...(features.audit?[{to:'/activity',label:t('activity'),Icon:Activity}]:[]),{to:'/settings',label:t('settings'),Icon:Settings}];
 return <div className="app-shell">
  <aside className="sidebar" aria-label="Primary navigation">
   <div className="brand"><span className="brand-icon"><Layers3 size={23}/></span><span>Sapling <small>WORKSPACE</small></span></div>
   <div className="workspace-choice"><span className="workspace-avatar">S</span><span><strong>{t('workspace')}</strong><small>{user?.role} · private organization</small></span></div>
   <span className="nav-label">WORKSPACE</span>
   <nav className="nav-list">{links.map(({to,label,Icon})=><NavLink end={to==='/'} key={to} to={to} className={({isActive})=>`nav-link ${isActive?'active':''}`}><Icon size={18}/>{label}</NavLink>)}</nav>
   <div className="sidebar-footer"><div className="help-text">Full-stack starter <span className="version">v1.0</span></div><div className="profile"><span className="profile-avatar">{user?.name?.charAt(0).toUpperCase()}</span><span><strong>{user?.name}</strong><small>{user?.email}</small></span></div></div>
  </aside>
  <div className="content-shell"><header className="topbar"><span className="breadcrumb">Sapling <span>/</span> {t('workspace')}</span><div className="top-actions"><select aria-label="Language" value={locale} onChange={e=>setLocale(e.target.value as 'en'|'es')}><option value="en">EN</option><option value="es">ES</option></select><button className="icon-button" aria-label="Toggle theme" onClick={toggle}>{theme==='dark'?<Sun size={18}/>:<Moon size={18}/>}</button><Button variant="secondary" onClick={async()=>{await logout();navigate('/login');}}><LogOut size={15}/> {t('signout')}</Button></div></header><main id="main-content" className="main-content">{children}</main><footer className="main-footer">Sapling full-stack template <span>·</span> React + Express + MongoDB</footer></div>
 </div>;
}
