import { Navigate, Route, Routes } from "react-router-dom";

import {WorkspaceNavigation} from "./components/WorkspaceNavigation";
import {FeatureContent} from "../common/layout/slots";
import { TasksPage } from "./pages/TasksPage";
import { CalendarPage } from "./pages/CalendarPage";
import { DashboardPage } from "./pages/DashboardPage";

const App = () => {
  return (
    <><WorkspaceNavigation/><FeatureContent>
      <Routes>
        <Route path="/" element={<Navigate to="/tasks" replace />} />
        <Route path="/tasks" element={<TasksPage />} />
        <Route path="/calendar" element={<CalendarPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="*" element={<Navigate to="/tasks" replace />} />
      </Routes>
    </FeatureContent></>
  );
};

export default App;
