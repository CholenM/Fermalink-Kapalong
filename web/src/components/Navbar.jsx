import {
  LayoutDashboard,
  FileSpreadsheet,
  Cpu,
  LogOut,
  Code2,
  Eye,
} from "lucide-react";

export default function Navbar({
  page,
  onNavigate,
  onLogout,
  userEmail,
  canToggleDevMode = false,
  isDeveloper = false,
  onToggleDevMode,
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-emerald-800/30 bg-emerald-700 text-white shadow-xs">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        {/* Brand */}
        <button
          onClick={() => onNavigate("dashboard")}
          className="flex cursor-pointer items-center gap-2.5 text-left"
        >
          <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl bg-white p-1 shadow-xs">
            <img
              src="/fermalink-logo.png"
              alt="Fermalink Logo"
              className="h-full w-full object-contain"
            />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold leading-tight tracking-tight text-white sm:text-xl">
                Fermalink
              </h1>
              <span className="rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                Kapalong
              </span>
            </div>
            <p className="text-xs text-emerald-100/90">
              Cacao Fermentation Monitor
            </p>
          </div>
        </button>

        {/* Navigation + Role Switch + Logout */}
        <div className="flex flex-wrap items-center gap-2">
          <nav className="flex items-center gap-1 rounded-xl bg-emerald-800/60 p-1">
            <button
              onClick={() => onNavigate("dashboard")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                page === "dashboard"
                  ? "bg-white text-emerald-800 shadow-2xs"
                  : "text-emerald-100 hover:text-white"
              }`}
            >
              <LayoutDashboard className="h-3.5 w-3.5" />
              Dashboard
            </button>

            <button
              onClick={() => onNavigate("records")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                page === "records"
                  ? "bg-white text-emerald-800 shadow-2xs"
                  : "text-emerald-100 hover:text-white"
              }`}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Records
            </button>

            {isDeveloper && (
              <button
                onClick={() => onNavigate("ota")}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  page === "ota"
                    ? "bg-amber-400 text-slate-900 shadow-2xs"
                    : "text-amber-200 hover:text-white"
                }`}
              >
                <Cpu className="h-3.5 w-3.5" />
                OTA &amp; Dev
              </button>
            )}
          </nav>

          {canToggleDevMode && (
            <button
              onClick={onToggleDevMode}
              title="Switch between Developer View and Client (Production) View"
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                isDeveloper
                  ? "bg-amber-400 text-slate-900 hover:bg-amber-300"
                  : "bg-white/15 text-white hover:bg-white/25"
              }`}
            >
              {isDeveloper ? (
                <>
                  <Code2 className="h-3.5 w-3.5" />
                  DEV VIEW
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  CLIENT VIEW
                </>
              )}
            </button>
          )}

          <button
            onClick={onLogout}
            title={userEmail || "Sign out"}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-800/80 px-3 py-1.5 text-xs font-semibold text-emerald-50 transition hover:bg-emerald-900"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </div>
    </header>
  );
}
