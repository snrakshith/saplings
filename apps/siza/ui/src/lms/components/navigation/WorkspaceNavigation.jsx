import {useAuth} from '../../context/AuthContext.jsx';
import {FeatureNavigation,FeatureLink,HeaderActions} from '../../../common/layout/slots';
export function WorkspaceNavigation(){
 const {user}=useAuth();
 return <><FeatureNavigation title="Learning"><FeatureLink to="/" label="Dashboard" end/><FeatureLink to="/courses" label="Courses"/></FeatureNavigation><HeaderActions><span>{user?.role==='admin'?'Instructor':'Learner'} · {user?'Verified workspace member':'Connect your workspace'}</span></HeaderActions></>;
}
