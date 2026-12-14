import {Outlet} from 'react-router-dom';
import {Header} from './Header';
import {Sidebar} from './Sidebar';
import {FeatureContent} from '../../../common/layout/slots';
export const ProtectedWorkspace=()=> <><Header/><Sidebar/><FeatureContent><Outlet/></FeatureContent></>;
