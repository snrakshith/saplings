import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

import {useAuth} from './context/AuthContext.jsx';
import {WorkspaceNavigation} from './components/navigation/WorkspaceNavigation.jsx';
import {Breadcrumbs} from './components/navigation/Breadcrumbs.jsx';
import {FeatureContent} from '../common/layout/slots';

const DashboardPage = lazy(() => import('./pages/DashboardPage.jsx'));
const CoursesPage = lazy(() => import('./pages/CoursesPage.jsx'));
const CourseDetailsPage = lazy(() => import('./pages/CourseDetailsPage.jsx'));
const CourseCreatePage = lazy(() => import('./pages/CourseCreatePage.jsx'));
const CourseEditPage = lazy(() => import('./pages/CourseEditPage.jsx'));

export default function App() {
  const {isLoading,user}=useAuth();
  const author=user?.role==='admin';
  if(isLoading)return <><WorkspaceNavigation/><FeatureContent><p role="status">Checking workspace access…</p></FeatureContent></>;

  return (
    <><WorkspaceNavigation/><FeatureContent><div className="mx-auto max-w-6xl space-y-6"><Breadcrumbs/>
      <Suspense fallback={<div className="p-6">Loading...</div>}>
        <Routes>
          <Route index element={<DashboardPage />} />
          <Route path="courses" element={<CoursesPage />} />
          <Route path="courses/new" element={author?<CourseCreatePage/>:<Navigate to="/courses" replace/>} />
          <Route path="courses/:courseId" element={<CourseDetailsPage />} />
          <Route path="courses/:courseId/edit" element={author?<CourseEditPage/>:<Navigate to="/courses" replace/>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </div></FeatureContent></>
  );
}
