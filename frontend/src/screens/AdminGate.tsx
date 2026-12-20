// The dashboard code is only downloaded once an admin is signed in. The server still checks every request.
import { lazy, Suspense } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../auth";
import { Screen } from "../ui";

const Admin = lazy(() => import("./Admin").then((m) => ({ default: m.Admin })));

const AdminListings = lazy(() => import("./AdminListings").then(m => ({ default: m.AdminListings })));

export function AdminGate({ listings = false }: { listings?: boolean }) {
  const { user, checking } = useAuth();
  // A saved session takes a moment to check.
  if (checking) return <p className="muted center" role="status">Loading…</p>;
  // To everyone else this address looks like any page that doesn't exist.
  if (user?.role !== "ADMIN") return <Navigate to="/" replace />;
  return (
    <Suspense fallback={<Screen title="Admin" back><p className="muted center" role="status">Loading…</p></Screen>}>
      {listings ? <AdminListings /> : <Admin />}
    </Suspense>
  );
}
