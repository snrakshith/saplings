import {Outlet} from 'react-router-dom';
import {Header} from './Header';
import {Sidebar} from './Sidebar';
export const Layout=()=> <><Header/><Sidebar/><div className="siza-feature-content"><Outlet/></div></>;
