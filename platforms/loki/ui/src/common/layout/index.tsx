import React from 'react';

const groups = [
  { name: 'Platform administration', links: [['Configuration','/config'],['DCS feature flags','/dcs']] },
  { name: 'Content management', links: [['CMS Editor','/cms'],['Content Studio','/content-studio']] },
  { name: 'Learning management', links: [['LMS','/lms']] },
  { name: 'Forms and surveys', links: [['Forma','/forma']] },
  { name: 'Productivity', links: [['Task Master','/task-master']] },
  { name: 'Document management', links: [['Vaulta','/vaulta']] },
  { name: 'Business operations', links: [['Business Suite','/business-suite']] },
  { name: 'Governance', links: [['Consent & compliance (local dev)','/governance']] },
  { name: 'Website creation', links: [['Web Builder','/web-builder']] },
] as const;

// Domain navigation deliberately loads a new document to isolate existing global
// styles, router basenames and provider state without rewriting domain components.
export const Sidebar: React.FC = () => {
  const pathname = window.location.pathname;
  return <nav aria-label="Loki domains" style={{flex:'0 0 230px',width:230,boxSizing:'border-box',height:'100vh',position:'sticky',top:0,overflowY:'auto',padding:'16px',background:'#fff',borderRight:'1px solid #ddd',fontFamily:'system-ui,sans-serif',fontSize:14,color:'#222'}}>
    <div style={{fontWeight:700,fontSize:20,marginBottom:24}}>Loki</div>
    {groups.map(group => <div key={group.name} style={{marginBottom:20}}>
      <div style={{fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:'.04em',color:'#666',marginBottom:6}}>{group.name}</div>
      {group.links.map(([label, href]) => {
        const active = pathname === href || pathname.startsWith(href + '/') || (pathname === '/' && href === '/config');
        return <a key={href} href={href} aria-current={active ? 'page' : undefined} style={{display:'block',padding:'8px 10px',margin:'2px 0',borderRadius:4,textDecoration:'none',color:active?'#1976d2':'#333',background:active?'#e3f2fd':'transparent',fontWeight:active?600:400}}>{label}</a>;
      })}
    </div>)}
  </nav>;
};
export const AppWrapper: React.FC<{children: React.ReactNode}> = ({children}) =>
  <div style={{display:'flex',minHeight:'100vh',width:'100%',alignItems:'flex-start'}}>
    <Sidebar />
    <div style={{flex:1,minWidth:0,overflow:'auto'}}>{children}</div>
  </div>;
