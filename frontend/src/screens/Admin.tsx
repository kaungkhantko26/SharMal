import { listingPath } from "../paths";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { request, useAuth } from "../auth";
import { Empty, Screen } from "../ui";

interface Overview {
  databaseMs: number;
  agents: { id: number; name: string; email: string; agentPhone: string; agentApproved: boolean }[];
  users: number;
  reports: { id: number; reason: string; detail: string; createdAt: string; listing: { id: number; title: string } }[];
  listings: number;
  last24h: Record<string, number>;
  events: { id: number; type: string; detail: string; ip: string | null; createdAt: string }[];
}

const types: Record<string, { label: string; tone: string }> = {
  LOGIN_BLOCKED: { label: "Attack blocked", tone: "red" },
  ADMIN_DENIED: { label: "Admin access denied", tone: "red" },
  SERVER_ERROR: { label: "Server error", tone: "red" },
  LOGIN_FAILED: { label: "Failed sign-in", tone: "amber" },
  LOGIN_OK: { label: "Sign-in", tone: "green" },
  SIGNUP: { label: "New account", tone: "green" },
};

const reportReasons: Record<string, string> = { RENTED: "Already rented", WRONG_INFO: "Wrong details", SCAM: "Possible scam", OTHER: "Other" };

const filters = {
  All: () => true,
  Security: (t: string) => ["LOGIN_BLOCKED", "ADMIN_DENIED", "LOGIN_FAILED"].includes(t),
  Errors: (t: string) => t === "SERVER_ERROR",
  Accounts: (t: string) => ["LOGIN_OK", "SIGNUP"].includes(t),
};

export function Admin() {
  const { user } = useAuth();
  const [data, setData] = useState<Overview | null>(null);
  const [down, setDown] = useState("");
  const [checked, setChecked] = useState<Date | null>(null);
  const [filter, setFilter] = useState<keyof typeof filters>("All");
  const isAdmin = user?.role === "ADMIN";

  const load = useCallback(async () => {
    try {
      setData(await request("/api/admin/overview"));
      setDown("");
    } catch (e) {
      setDown((e as Error).message);
    }
    setChecked(new Date());
  }, []);

  // Refresh every 30 seconds while the page is open.
  useEffect(() => {
    if (!isAdmin) return;
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [isAdmin, load]);

  const setApproved = async (id: number, approved: boolean) => {
    try {
      await request(`/api/admin/agents/${id}`, { approved });
      await load();
    } catch (e) {
      setDown((e as Error).message);
    }
  };

  const resolve = async (id: number) => {
    try {
      await request(`/api/admin/reports/${id}/resolve`, {});
      await load();
    } catch (e) {
      setDown((e as Error).message);
    }
  };

  if (!isAdmin) {
    return (
      <Screen title="Admin" back>
        <Empty icon="user" title="Admins only" text="Sign in with an admin account to see this page." action="Sign in" to="/signin" />
      </Screen>
    );
  }

  const count = (type: string) => data?.last24h[type] ?? 0;
  const stats: [string, number, boolean][] = [
    ["Attacks blocked", count("LOGIN_BLOCKED"), true],
    ["Failed sign-ins", count("LOGIN_FAILED"), false],
    ["Server errors", count("SERVER_ERROR"), true],
    ["Admin access denied", count("ADMIN_DENIED"), true],
  ];
  const events = data?.events.filter((e) => filters[filter](e.type)) ?? [];

  return (
    <Screen title="Admin" back>
      <Link className="admin-workspace-link" to="/admin/listings"><span><strong>Listing workspace</strong><small>Create homes, update prices and availability, and repair photo links.</small></span><span aria-hidden="true">→</span></Link>
      <section className={down ? "card health down" : "card health"} role="status">
        <h2>{down ? "Server problem" : data ? "All systems online" : "Checking…"}</h2>
        <p className="muted">
          {down || (data && `Database replied in ${data.databaseMs} ms · ${data.users} accounts · ${data.listings} listings`)}
        </p>
        {checked && <small className="muted">Last checked {checked.toLocaleTimeString()}</small>}
        <button className="btn outline" onClick={load}>Check now</button>
      </section>

      {data && (
        <>
          <h2>Listing reports</h2>
          <div className="card log">
            {data.reports?.map((r) => (
              <div className="log-row" key={r.id}>
                <span className={`tag ${r.reason === "SCAM" ? "red" : "amber"}`}>{reportReasons[r.reason] ?? r.reason}</span>
                <Link to={listingPath(r.listing.id)}>{r.listing.title}</Link>
                {r.detail && <span>{r.detail}</span>}
                <small className="muted">{new Date(r.createdAt).toLocaleString()}</small>
                <button className="btn outline small" onClick={() => resolve(r.id)}>Mark resolved</button>
              </div>
            ))}
            {!data.reports?.length && <p className="muted center">No open reports.</p>}
          </div>

          <h2>Agents</h2>
          <div className="card log">
            {data.agents.map((a) => (
              <div className="log-row" key={a.id}>
                <span className={`tag ${a.agentApproved ? "green" : "amber"}`}>{a.agentApproved ? "Approved" : "Waiting"}</span>
                <span>{a.name} · {a.agentPhone}</span>
                <small className="muted">{a.email}</small>
                <button className="btn outline small" onClick={() => setApproved(a.id, !a.agentApproved)}>
                  {a.agentApproved ? "Remove approval" : "Approve"}
                </button>
              </div>
            ))}
            {!data.agents.length && <p className="muted center">No agents have registered.</p>}
          </div>

          <h2>Last 24 hours</h2>
          <div className="stats">
            {stats.map(([label, n, serious]) => (
              <div className={serious && n ? "card stat alert" : "card stat"} key={label}>
                <strong>{n}</strong><span className="muted">{label}</span>
              </div>
            ))}
          </div>

          <h2>Activity log</h2>
          <div className="chips">
            {(Object.keys(filters) as (keyof typeof filters)[]).map((f) => (
              <button key={f} className={f === filter ? "btn" : "btn outline"} aria-pressed={f === filter} onClick={() => setFilter(f)}>{f}</button>
            ))}
          </div>
          <div className="card log">
            {events.map((e) => (
              <div className="log-row" key={e.id}>
                <span className={`tag ${types[e.type]?.tone ?? ""}`}>{types[e.type]?.label ?? e.type}</span>
                <span>{e.detail}</span>
                <small className="muted">{new Date(e.createdAt).toLocaleString()}{e.ip && ` · ${e.ip}`}</small>
              </div>
            ))}
            {!events.length && <p className="muted center">Nothing recorded yet.</p>}
          </div>
        </>
      )}
    </Screen>
  );
}
