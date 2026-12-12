import {FeatureNavigation,FeatureLink} from '../../common/layout/slots';
const navItems=[
 {to:'/tasks',label:'Tasks',description:'Organize and manage tasks',icon:'✅'},
 {to:'/calendar',label:'Calendar',description:'Visualize deadlines',icon:'🗓️'},
 {to:'/dashboard',label:'Dashboard',description:'Track productivity insights',icon:'📊'}
];
export const WorkspaceNavigation=()=> <>

 <FeatureNavigation title="Task Master">{navItems.map(item=><FeatureLink key={item.to} {...item}/>)}<small>Focus. Organize. Deliver.</small><small>Stay ahead of your schedule with Task Master.</small></FeatureNavigation>
</>;
