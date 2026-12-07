import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Route, Routes } from 'react-router-dom';
import './index.css';
import { AuthGate } from './components/AuthGate';
import { DrillProvider } from './components/Drill';
import { Layout } from './components/Layout';
import { DataProvider } from './store/DataContext';
import AdvancedPage from './pages/AdvancedPage';
import CirclePage from './pages/CirclePage';
import DomainPage from './pages/DomainPage';
import ExplorerPage from './pages/ExplorerPage';
import ImpactPage from './pages/ImpactPage';
import MonthlyPage from './pages/MonthlyPage';
import OverviewPage from './pages/OverviewPage';
import PeriodsPage from './pages/PeriodsPage';
import ReopenPage from './pages/ReopenPage';
import ReportsPage from './pages/ReportsPage';
import ResolutionPage from './pages/ResolutionPage';
import RfoPage from './pages/RfoPage';
import SettingsPage from './pages/SettingsPage';
import UploadPage from './pages/UploadPage';
import VendorPage from './pages/VendorPage';
import WorkbenchPage from './pages/WorkbenchPage';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthGate>
      <DataProvider>
        <HashRouter>
          <DrillProvider>
            <Layout>
              <Routes>
                <Route path="/" element={<OverviewPage />} />
                <Route path="/monthly" element={<MonthlyPage />} />
                <Route path="/periods" element={<PeriodsPage />} />
                <Route path="/domain" element={<DomainPage />} />
                <Route path="/circle" element={<CirclePage />} />
                <Route path="/resolution" element={<ResolutionPage />} />
                <Route path="/reopen" element={<ReopenPage />} />
                <Route path="/vendor" element={<VendorPage />} />
                <Route path="/impact" element={<ImpactPage />} />
                <Route path="/rfo" element={<RfoPage />} />
                <Route path="/advanced" element={<AdvancedPage />} />
                <Route path="/workbench" element={<WorkbenchPage />} />
                <Route path="/explorer" element={<ExplorerPage />} />
                <Route path="/reports" element={<ReportsPage />} />
                <Route path="/upload" element={<UploadPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<OverviewPage />} />
              </Routes>
            </Layout>
          </DrillProvider>
        </HashRouter>
      </DataProvider>
    </AuthGate>
  </StrictMode>,
);
