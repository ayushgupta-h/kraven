import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { CustomCursor } from "./components/chrome/CustomCursor";
import { MotionProvider } from "./components/chrome/MotionProvider";
import { Navbar } from "./components/chrome/Navbar";
import { PageTransition } from "./components/chrome/PageTransition";
import { PlatformModeProvider } from "./components/chrome/PlatformModeProvider";
import { ScrollProgressBar } from "./components/chrome/ScrollProgressBar";
import { SmoothScrollProvider } from "./components/chrome/SmoothScrollProvider";
import AssistantPage from "./pages/AssistantPage";
import AuthCallbackPage from "./pages/AuthCallbackPage";
import AuthPage from "./pages/AuthPage";
import DashboardPage from "./pages/DashboardPage";
import DiscoverPage from "./pages/DiscoverPage";
import InternshipDetailPage from "./pages/InternshipDetailPage";
import InterviewPage from "./pages/InterviewPage";
import LandingPage from "./pages/LandingPage";
import ProfilePage from "./pages/ProfilePage";
import RoadmapPage from "./pages/RoadmapPage";
import SettingsPage from "./pages/SettingsPage";
import TrackerPage from "./pages/TrackerPage";

function LandingOrCallback() {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  if (
    params.has("code") ||
    params.has("error") ||
    params.has("error_description") ||
    location.hash.includes("access_token=")
  ) {
    return <Navigate to={`/auth/callback${location.search}${location.hash}`} replace />;
  }
  return <LandingPage />;
}

export function App() {
  return (
    <MotionProvider>
      <BrowserRouter>
        <SmoothScrollProvider>
          <PlatformModeProvider>
            <ScrollProgressBar />
            <CustomCursor />
            <Navbar />
            <PageTransition>
              <Routes>
                <Route path="/" element={<LandingOrCallback />} />
                <Route path="/auth" element={<AuthPage />} />
                <Route path="/auth/callback" element={<AuthCallbackPage />} />
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/discover" element={<DiscoverPage />} />
                <Route path="/internships/:id" element={<InternshipDetailPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/assistant" element={<AssistantPage />} />
                <Route path="/interview" element={<InterviewPage />} />
                <Route path="/tracker" element={<TrackerPage />} />
                <Route path="/roadmap" element={<RoadmapPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </PageTransition>
          </PlatformModeProvider>
        </SmoothScrollProvider>
      </BrowserRouter>
    </MotionProvider>
  );
}

export default App;
