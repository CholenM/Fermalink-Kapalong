// ============================================================================
// Role Helpers — Kapalong Client (Admin) vs. Developer
// Any authenticated user defaults to "admin" (clean cooperative UI).
// Accounts with app_metadata.role === "developer" unlock Developer tools
// (OTA Firmware Manager, Add Logger, Interval Control, ESP32-S3 Config Values).
// ============================================================================

export function getUserRole(session) {
  const appRole = session?.user?.app_metadata?.role;
  const userRole = session?.user?.user_metadata?.role;
  const role = String(appRole || userRole || "admin").toLowerCase();
  return role === "developer" ? "developer" : "admin";
}

export function isDeveloperUser(session) {
  return getUserRole(session) === "developer";
}
