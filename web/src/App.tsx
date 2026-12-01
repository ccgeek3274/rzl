import { lazy, Suspense } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { Spin } from 'antd';
import { SeasonIndex, SeasonLayout } from './pages/season/SeasonLayout';
import { StandingsTab } from './pages/season/StandingsTab';
import { LoadingBar } from './components/LoadingBar';
import { AuthButton } from './components/AuthButton';

// Pořadí (the public landing page) is in the main bundle; every other tab loads when opened, so browsing does not
// download the operator's screens (forms, pairing, checks).
const named = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] })));
const SeasonsPage = named(() => import('./pages/Seasons'), 'SeasonsPage');
const TournamentsTab = named(() => import('./pages/season/TournamentsTab'), 'TournamentsTab');
const TournamentPage = named(() => import('./pages/season/TournamentPage'), 'TournamentPage');
const PlayersTab = named(() => import('./pages/season/PlayersTab'), 'PlayersTab');
const IdentityTab = named(() => import('./pages/season/IdentityTab'), 'IdentityTab');
const IssuesTab = named(() => import('./pages/season/IssuesTab'), 'IssuesTab');
const ClubsTab = named(() => import('./pages/season/ClubsTab'), 'ClubsTab');
const SettingsTab = named(() => import('./pages/season/SettingsTab'), 'SettingsTab');

const page = (el: React.ReactNode) => <Suspense fallback={<Spin style={{ display: 'block', margin: 48 }} />}>{el}</Suspense>;

export function App() {
  return (
    <>
      <LoadingBar />
      <header className="app-header">
        <Link to="/" className="app-brand">
          <span style={{ fontSize: 22 }}>♞</span> RŽL · evidence výsledků
        </Link>
        <AuthButton />
      </header>
      <main className="app-content">
        <Routes>
          <Route path="/" element={page(<SeasonsPage />)} />
          <Route path="/s/:seasonId" element={<SeasonLayout />}>
            <Route index element={<SeasonIndex />} />
            <Route path="turnaje" element={page(<TournamentsTab />)} />
            <Route path="turnaje/:tournamentId" element={page(<TournamentPage />)} />
            <Route path="parovani" element={page(<IdentityTab />)} />
            <Route path="kontrola" element={page(<IssuesTab />)} />
            <Route path="poradi" element={<StandingsTab />} />
            <Route path="hraci" element={page(<PlayersTab />)} />
            <Route path="oddily" element={page(<ClubsTab />)} />
            <Route path="nastaveni" element={page(<SettingsTab />)} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  );
}
