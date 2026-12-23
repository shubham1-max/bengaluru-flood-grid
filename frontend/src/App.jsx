import { BrowserRouter, Route, Routes } from "react-router";
import { FloodAppProvider } from "./context/FloodAppContext";
import AppShell from "./components/layout/AppShell";
import MapOverviewPage from "./pages/MapOverviewPage";
import AdvisoryPage from "./pages/AdvisoryPage";
import ReportPage from "./pages/ReportPage";
import DispatchPage from "./pages/DispatchPage";

export function AppRoutes() {
  return (
    <FloodAppProvider>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<MapOverviewPage />} />
          <Route path="advisory" element={<AdvisoryPage />} />
          <Route path="report" element={<ReportPage />} />
          <Route path="dispatch" element={<DispatchPage />} />
        </Route>
      </Routes>
    </FloodAppProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
