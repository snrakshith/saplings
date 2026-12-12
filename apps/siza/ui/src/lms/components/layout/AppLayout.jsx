import {useAuth} from '../../context/AuthContext.jsx';
import {Breadcrumbs} from '../navigation/Breadcrumbs.jsx';
import {FeatureNavigation,FeatureLink,HeaderActions} from '../../../common/layout/slots';
export const AppLayout=({children})=>{
 const {user}=useAuth();
 return <>
  <FeatureNavigation title="Learning"><FeatureLink to="/" label="Dashboard" end/><FeatureLink to="/courses" label="Courses"/></FeatureNavigation>
  <HeaderActions><span>{user?.role==='admin'?'Instructor':'Learner'} · {user?'Verified workspace member':'Connect your workspace'}</span></HeaderActions>
  <div className="siza-feature-content"><div className="mx-auto max-w-6xl space-y-6"><Breadcrumbs/>{children}</div></div>
 </>;
};
