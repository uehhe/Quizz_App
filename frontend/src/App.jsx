import { Navigate, Route, Routes } from 'react-router-dom';
import Navbar from './components/Navbar';
import PasscodeModal from './components/PasscodeModal';
import HomePage from './pages/HomePage';
import EditorPage from './pages/EditorPage';
import PlayPage from './pages/PlayPage';
import AIGeneratorPage from './pages/AIGeneratorPage';
import ReportsPage from './pages/ReportsPage';

export default function App() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Navbar />
      <main className="pb-16">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/editor/:id" element={<EditorPage />} />
          <Route path="/play/:id" element={<PlayPage />} />
          <Route path="/ai-generator" element={<AIGeneratorPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <PasscodeModal />
    </div>
  );
}
