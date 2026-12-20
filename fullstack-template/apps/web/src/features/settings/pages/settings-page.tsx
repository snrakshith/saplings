import {useAuth} from '../../../core/auth/auth-context';
import {useLocale} from '../../../core/i18n/locale';
import {useTheme} from '../../../core/theme/theme';
import {useDocumentTitle} from '../../../shared/hooks/use-document-title';
import {Button} from '../../../shared/components/ui/button';
export function SettingsPage(){
 useDocumentTitle('Settings');const {user}=useAuth();const {locale,setLocale}=useLocale();const {theme,toggle}=useTheme();
 return <><div className="page-header"><div><div className="eyebrow">PREFERENCES</div><h1>Settings</h1><p>Account details and workspace preferences.</p></div></div><div className="settings-grid"><section className="panel settings-panel"><h2>Profile</h2><dl><dt>Name</dt><dd>{user?.name}</dd><dt>Email</dt><dd>{user?.email}</dd><dt>Role</dt><dd>{user?.role}</dd><dt>Tenant ID</dt><dd className="mono">{user?.tenantId}</dd></dl></section><section className="panel settings-panel"><h2>Appearance & language</h2><p>Personal preferences are stored locally in this browser.</p><div className="setting-row"><span>Theme <small>{theme} mode</small></span><Button variant="secondary" onClick={toggle}>Switch theme</Button></div><div className="setting-row"><span>Language <small>English or Español</small></span><select value={locale} aria-label="Choose language" onChange={e=>setLocale(e.target.value as 'en'|'es')}><option value="en">English</option><option value="es">Español</option></select></div></section></div></>;
}
