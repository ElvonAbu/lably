import { DEV_TOOLS } from "./devTools";
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Suspense, lazy, useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import ProtectedRoute from "./components/ProtectedRoute/ProtectedRoute";
import SplashScreen from "./components/SplashScreen/SplashScreen";
import CommsProvider from "./comms/CommsProvider";
import SetupGate from "./components/SetupGate/SetupGate";

const LandingPage = lazy(() => import("./pages/LandingPage"));
const Signup = lazy(() => import("./pages/Signup"));
const Login = lazy(() => import("./pages/Login"));
const Home = lazy(() => import("./pages/Home"));
const VerifyOtp = lazy(() => import("./components/VerifyOtp/VerifyOtp"));
const ForgotPassword = lazy(() => import("./components/ForgotPassword/ForgotPassword"));
const ResetPassword = lazy(() => import("./components/ResetPassword/ResetPassword"));
const PasswordUpdated = lazy(() => import("./components/PasswordUpdated/PasswordUpdated"));
const LocationSearch = lazy(() => import("./pages/LocationSearch"));
const MapLayout = lazy(() => import("./layouts/MapLayout"));
const CallTest = lazy(() => import("./pages/CallTest"));
const ScientistJob = lazy(() => import("./pages/ScientistJob"));

const SPLASH_SHOWN_KEY = "lably_splash_shown";

const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;

// Opened from the Home Screen icon while signed in: skip the marketing page and go to the app.
function LandingGate() {
  const [checking, setChecking] = useState(isStandalone);
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    if (!checking) return;
    createClient(import.meta.env.VITE_supabaseurl, import.meta.env.VITE_supabasekey).auth.getSession()
      .then(({ data }) => setSignedIn(Boolean(data?.session)))
      .catch(() => {})
      .finally(() => setChecking(false));
  }, [checking]);
  if (checking) return <div style={{ minHeight: "100vh" }} />;
  return signedIn ? <Navigate to="/home" replace /> : <LandingPage />;
}

// The request screen needs what /home hands it. iOS restores the last address with that thrown away (a dead page): start from /home instead.
function LocationSearchGuard({ children }) {
  const loc = useLocation();
  // a tapped notification opens /location-search?job=<id>&open=chat|timeline|checkout straight from a cold start
  const fromNotification = new URLSearchParams(loc.search).has("job");
  return loc.key === "default" && !loc.state && !fromNotification ? <Navigate to="/home" replace /> : children;
}

// notification tapped while the app is already open: go where it points (a message opens the chat, ...)
function PushOpen() {
  const navigate = useNavigate();
  useEffect(() => {
    const go = (e) => {
      try {
        const u = new URL(e.detail, window.location.origin); // the service worker sends a full address
        navigate(u.pathname + u.search);
      } catch {
        /* ignore a bad link */
      }
    };
    window.addEventListener("lably:open", go);
    return () => window.removeEventListener("lably:open", go);
  }, [navigate]);
  return null;
}

function App() {

  const [showSplash, setShowSplash] = useState(

    () => !sessionStorage.getItem(SPLASH_SHOWN_KEY)

  );

  const handleSplashFinish = () => {

    sessionStorage.setItem(SPLASH_SHOWN_KEY, "1");

    setShowSplash(false);

  };

  if (showSplash) {

    return <SplashScreen onFinish={handleSplashFinish} />;

  }

  return (
    <BrowserRouter>
      <PushOpen />
      <Suspense fallback={<div style={{ minHeight: "100vh" }} />}>
        <Routes>
          <Route path="/" element={<LandingGate />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/login" element={<Login />} />
          <Route path="/scientist-job" element={<ScientistJob />} />
          <Route path="/verify" element={<VerifyOtp />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/password-updated" element={<PasswordUpdated />} />

          {/* One persistent map shared by both pages */}
          <Route
            element={
              <ProtectedRoute>
{/* after login: install the app + allow notifications first, then the app (and live chat/calls) starts */}
<SetupGate>
  <CommsProvider>
    <MapLayout />
  </CommsProvider>
</SetupGate>
              </ProtectedRoute>
            }
          >
            <Route path="/home" element={<Home />} />
            <Route path="/location-search" element={<LocationSearchGuard><LocationSearch /></LocationSearchGuard>} />
            {DEV_TOOLS && <Route path="/call-test" element={<CallTest />} />}
          </Route>
          <Route
            path="*"
            element={
              <div style={{ padding: 24, fontFamily: "system-ui" }}>
                <h2>Page not found</h2>
                <a href="/">Go to the start</a>
              </div>
            }
          />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;