import {lazy,Suspense} from 'react';
import type {ReactNode} from 'react';
import {Navigate,Route,Routes} from 'react-router-dom';
import {useAuth} from '../core/auth/auth-context';
import {Loading} from '../shared/components/ui/loading';
import {Shell} from './layouts/shell';
import {AuthPage} from '../features/auth/pages/auth-page';
const DashboardPage=lazy(()=>import('../features/dashboard/pages/dashboard-page').then(x=>({default:x.DashboardPage})));
const TasksPage=lazy(()=>import('../features/tasks/pages/tasks-page').then(x=>({default:x.TasksPage})));
const ActivityPage=lazy(()=>import('../features/audit/pages/activity-page').then(x=>({default:x.ActivityPage})));
const SettingsPage=lazy(()=>import('../features/settings/pages/settings-page').then(x=>({default:x.SettingsPage})));
function Private({children}:{children:ReactNode}){
 const {user,loading}=useAuth();if(loading)return <Loading/>;if(!user)return <Navigate to="/login" replace/>;
 return <Shell><Suspense fallback={<Loading/>}>{children}</Suspense></Shell>;
}
export default function App(){return <Routes>
 <Route path="/login" element={<AuthPage mode="login"/>}/><Route path="/register" element={<AuthPage mode="register"/>}/>
 <Route path="/" element={<Private><DashboardPage/></Private>}/><Route path="/tasks" element={<Private><TasksPage/></Private>}/><Route path="/activity" element={<Private><ActivityPage/></Private>}/><Route path="/settings" element={<Private><SettingsPage/></Private>}/>
 <Route path="*" element={<Navigate to="/" replace/>}/></Routes>;}
