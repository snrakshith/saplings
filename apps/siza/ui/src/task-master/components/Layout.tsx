import type {PropsWithChildren} from 'react';
import {FeatureNavigation,FeatureLink} from '../../common/layout/slots';
const navItems=[
 {to:'/tasks',label:'Tasks',description:'Organize and manage tasks',icon:'✅'},
 {to:'/calendar',label:'Calendar',description:'Visualize deadlines',icon:'🗓️'},
 {to:'/dashboard',label:'Dashboard',description:'Track productivity insights',icon:'📊'}
];
export const Layout=({children}:PropsWithChildren)=><>
 <FeatureNavigation title="Task Master">{navItems.map(item=><FeatureLink key={item.to} {...item}/>)}<small>Focus. Organize. Deliver.</small></FeatureNavigation>
 <div className="siza-feature-content">{children}</div>
</>;
