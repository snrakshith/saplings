import {createContext,useContext,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {NavLink} from 'react-router-dom';
export type ShellSlots={navigation:HTMLElement|null;actions:HTMLElement|null};
export const ShellSlotsContext=createContext<ShellSlots|null>(null);
function Slot({name,children}:{name:keyof ShellSlots;children:ReactNode}){
 const slots=useContext(ShellSlotsContext);
 // Context is retained across the portal, including feature router and auth providers.
 return slots?.[name]?createPortal(children,slots[name]!):null;
}
export function FeatureNavigation({title,children}:{title:string;children:ReactNode}){
 return <Slot name="navigation"><div className="siza-feature-navigation" aria-label={title+' navigation'}><div className="siza-nav-heading">{title}</div>{children}</div></Slot>;
}
export function HeaderActions({children}:{children:ReactNode}){return <Slot name="actions">{children}</Slot>;}
export function FeatureLink({to,label,description,icon,end=false}:{to:string;label:string;description?:string;icon?:ReactNode;end?:boolean}){
 return <NavLink to={to} end={end} className={({isActive})=>'siza-feature-link'+(isActive?' is-active':'')}>{icon&&<span aria-hidden="true">{icon}</span>}<span>{label}{description&&<small>{description}</small>}</span></NavLink>;
}
export function FeatureButton({children,active=false,onClick}:{children:ReactNode;active?:boolean;onClick:()=>void}){
 return <button type="button" className={'siza-feature-link'+(active?' is-active':'')} aria-current={active?'page':undefined} onClick={onClick}>{children}</button>;
}
export function FeatureGroup({title,children}:{title:string;children:ReactNode}){return <div className="siza-feature-group"><div className="siza-nav-heading">{title}</div>{children}</div>;}
