import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { api } from './api';
import { EventWorkspace } from './pages/EventWorkspace';
import { LandingPage } from './pages/LandingPage';
import { OrganizerDashboard } from './pages/OrganizerDashboard';
import { ParticipantPortal } from './pages/ParticipantPortal';
import type { Organizer } from './types';

export function App() {
  const [organizer, setOrganizer] = useState<Organizer | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  useEffect(() => {
    api.auth
      .me()
      .then((res) => setOrganizer(res.organizer))
      .catch(() => setOrganizer(null))
      .finally(() => setCheckingAuth(false));
  }, []);

  async function handleLogout() {
    await api.auth.logout().catch(() => {});
    setOrganizer(null);
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/p/:token" element={<ParticipantPortal />} />
        <Route
          path="/"
          element={
            checkingAuth ? (
              <div className="min-h-screen bg-[#FAF7F2] p-12 text-center text-sm text-stone-500">
                Loading Manito-Manita...
              </div>
            ) : organizer ? (
              <OrganizerDashboard organizer={organizer} onLogout={handleLogout} />
            ) : (
              <LandingPage onAuthenticated={setOrganizer} />
            )
          }
        />
        <Route
          path="/events/:eventId"
          element={
            checkingAuth ? (
              <div className="min-h-screen bg-[#FAF7F2] p-12 text-center text-sm text-stone-500">
                Loading...
              </div>
            ) : organizer ? (
              <EventWorkspace />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
