import {Link} from 'react-router-dom';
import {ArrowUpRight,CheckCircle2,Clock3,ListTodo,Activity,ShieldCheck} from 'lucide-react';
import {useAuth} from '../../../core/auth/auth-context';
import {useLocale} from '../../../core/i18n/locale';
import {useTasks} from '../../tasks/hooks/use-tasks';
import {TaskForm} from '../../tasks/components/task-form';
import {TaskTable} from '../../tasks/components/task-table';
import {Loading} from '../../../shared/components/ui/loading';
import {useDocumentTitle} from '../../../shared/hooks/use-document-title';
export function DashboardPage(){
 const {user}=useAuth();const {t}=useLocale();const {data,isPending,isError,error}=useTasks();useDocumentTitle('Overview');
 const tasks=data?.data??[];const completed=tasks.filter(v=>v.status==='done').length;const progressing=tasks.filter(v=>v.status==='in_progress').length;
 return <><div className="page-header"><div><div className="eyebrow"><span className="live-dot"/> YOUR WORKSPACE IS ONLINE</div><h1>{t('welcome')}, {user?.name?.split(' ')[0]} <span className="wave">✳</span></h1><p>Here's what's happening across your workspace today.</p></div><TaskForm/></div>
 <div className="stats-grid"><div className="stat-card"><div className="stat-top"><span>All tasks</span><ListTodo size={19}/></div><strong>{tasks.length}</strong><small>Current workspace tasks</small></div><div className="stat-card"><div className="stat-top"><span>In progress</span><Clock3 size={19}/></div><strong>{progressing}</strong><small>Currently being worked on</small></div><div className="stat-card"><div className="stat-top"><span>Completed</span><CheckCircle2 size={19}/></div><strong>{completed}</strong><small>Tasks finished</small></div></div>
 <div className="content-grid"><section className="panel"><div className="panel-heading"><div><h2>Recent tasks</h2><p>Your latest work items</p></div><Link className="plain-link" to="/tasks">View all <ArrowUpRight size={16}/></Link></div>{isPending?<Loading/>:isError?<p role="alert" className="form-error">{error.message}</p>:<TaskTable tasks={tasks.slice(0,5)}/>}</section><aside className="aside-stack"><section className="panel highlight-panel"><div className="highlight-icon"><ShieldCheck size={20}/></div><h2>Secure by design</h2><p>Tenant-scoped data access, signed sessions, CSRF validation, and audit events are built into this starter.</p><Link className="plain-link" to="/settings">View settings <ArrowUpRight size={16}/></Link></section><section className="panel mini-panel"><div className="mini-top"><Activity size={18}/><span>Environment</span></div><div className="environment-row"><span><span className="live-dot"/>API connected</span><span className="muted">Active session</span></div></section></aside></div>
 </>;
}
