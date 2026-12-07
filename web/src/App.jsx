import { useEffect, useState } from "react";
import { supabase, isSupabaseConfigured } from "./lib/supabase";
import { isDeveloperUser } from "./lib/roles";

import Navbar from "./components/Navbar";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Records from "./pages/Records";
import DeveloperOta from "./pages/DeveloperOta";

export default function App() {
  const [session, setSession] = useState(undefined);
  const [page, setPage] = useState("dashboard");
  const [devModeEnabled, setDevModeEnabled] = useState(true);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setSession(null);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession ?? null);
    });

    return () => subscription.unsubscribe();
  }, []);

  if (!isSupabaseConfigured) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
        <div className="max-w-lg rounded-3xl border border-slate-200 bg-white p-8 shadow-md">
          <h1 className="text-xl font-bold text-slate-900">
            Fermalink Kapalong Setup Required
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Create a{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5">.env</code>{" "}
            file in{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5">web/</code>{" "}
            using{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5">
              .env.example
            </code>{" "}
            with your <strong>VITE_SUPABASE_URL</strong> and{" "}
            <strong>VITE_SUPABASE_ANON_KEY</strong>.
          </p>
        </div>
      </div>
    );
  }

  if (session === undefined) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-sm font-semibold text-emerald-700">
          Loading Fermalink Kapalong...
        </p>
      </div>
    );
  }

  if (!session) {
    return <Login />;
  }

  const canToggleDevMode = isDeveloperUser(session);
  const isDeveloper = canToggleDevMode && devModeEnabled;

  // If developer switches to Client View while on OTA tab, return to Dashboard
  const activePage = page === "ota" && !isDeveloper ? "dashboard" : page;

  const handleLogout = async () => {
    await supabase.auth.signOut();
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar
        page={activePage}
        onNavigate={setPage}
        onLogout={handleLogout}
        userEmail={session.user?.email}
        canToggleDevMode={canToggleDevMode}
        isDeveloper={isDeveloper}
        onToggleDevMode={() => setDevModeEnabled((prev) => !prev)}
      />

      {activePage === "dashboard" && (
        <Dashboard
          onOpenRecords={() => setPage("records")}
          isDeveloper={isDeveloper}
        />
      )}

      {activePage === "records" && <Records />}

      {activePage === "ota" && isDeveloper && (
        <DeveloperOta userEmail={session.user?.email} />
      )}
    </div>
  );
}
