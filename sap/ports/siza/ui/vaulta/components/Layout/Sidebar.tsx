import {FiHome,FiFolder,FiFile,FiSearch,FiShare2,FiStar,FiTrash2,FiUser} from 'react-icons/fi';
import {FeatureNavigation,FeatureGroup,FeatureLink} from '../../../common/layout/slots';
const groups=[
 {title:'Main',items:[{to:'/dashboard',icon:FiHome,label:'Dashboard'},{to:'/files',icon:FiFile,label:'Files'},{to:'/folders',icon:FiFolder,label:'Folders'}]},
 {title:'Tools',items:[{to:'/search',icon:FiSearch,label:'Search'},{to:'/shared',icon:FiShare2,label:'Shared'},{to:'/starred',icon:FiStar,label:'Starred'},{to:'/bin',icon:FiTrash2,label:'Bin'}]},
 {title:'Account',items:[{to:'/profile',icon:FiUser,label:'Profile'}]}
];
export const Sidebar=()=> <FeatureNavigation title="Vaulta">{groups.map(group=><FeatureGroup key={group.title} title={group.title}>{group.items.map(item=><FeatureLink key={item.to} to={item.to} label={item.label} icon={<item.icon size={16}/>}/>)}</FeatureGroup>)}</FeatureNavigation>;
