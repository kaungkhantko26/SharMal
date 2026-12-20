import { listingPath } from "../paths";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { request, requestAll, requestPage, useAuth } from "../auth";
import { useLang } from "../i18n";
import { Avatar, ConfirmDialog, Empty, Screen } from "../ui";

interface AgentRow {
  id: number;
  name: string;
  email: string;
  agentPhone: string;
  agentPhoto: string | null;
  agentApproved: boolean;
  previousAgentPhone: string | null;
  previousAgentPhoto: string | null;
}

interface Overview {
  databaseMs: number;
  agents: AgentRow[];
  users: number;
  reports: { id: number; reason: string; detail: string; createdAt: string; listing: { id: number; title: string } }[];
  listings: number;
  last24h: Record<string, number>;
  events: { id: number; type: string; detail: string; ip: string | null; createdAt: string }[];
}

interface DeletedListing {
  id: number;
  title: string;
  deletedAt: string | null;
  township: { name: string };
}

interface ConfirmState {
  title: string;
  text: string;
  confirm: string;
  run: () => Promise<void>;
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

const hasReview = (agent: AgentRow) => agent.previousAgentPhone !== null || agent.previousAgentPhoto !== null;

export function Admin() {
  const { t } = useLang();
  const { user } = useAuth();
  const [agentPage, setAgentPage] = useState(1);
  const [moreAgents, setMoreAgents] = useState(false);
  const [data, setData] = useState<Overview | null>(null);
  const [deleted, setDeleted] = useState<DeletedListing[] | null>(null);
  const [down, setDown] = useState("");
  const [checked, setChecked] = useState<Date | null>(null);
  const [filter, setFilter] = useState<keyof typeof filters>("All");
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [busy, setBusy] = useState(false);
  const isAdmin = user?.role === "ADMIN";

  const load = useCallback(async () => {
    try {
      const [overview, removed, agents] = await Promise.all([
        request("/api/admin/overview"),
        requestAll<DeletedListing>("/api/admin/listings/deleted"),
        requestPage<AgentRow>("/api/admin/agents", agentPage),
      ]);
      setData({ ...overview, agents: agents.data });
      setMoreAgents(agents.pagination.hasMore);
      setDeleted(removed);
      setDown("");
    } catch (e) {
      setDown((e as Error).message);
    }
    setChecked(new Date());
  }, [agentPage]);

  // Refresh every 30 seconds while the page is open.
  useEffect(() => {
    if (!isAdmin) return;
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [isAdmin, load]);

  const decide = async (id: number, approved: boolean, revert = false) => {
    setBusy(true);
    try {
      await request(`/api/admin/agents/${id}`, { approved, ...(revert ? { revert: true } : {}) });
      setConfirm(null);
      await load();
    } catch (e) {
      setDown((e as Error).message);
      setConfirm(null);
    }
    setBusy(false);
  };

  const askReject = (agent: AgentRow) => {
    const review = hasReview(agent);
    setConfirm(review
      ? {
          title: "Reject this update?",
          text: "The previous phone number and photo will be restored, and the earlier profile will be approved again.",
          confirm: "Reject update",
          run: () => decide(agent.id, false, true),
        }
      : agent.agentApproved
        ? {
            title: "Remove approval?",
            text: "This agent will be hidden from the public list until you approve them again.",
            confirm: "Remove approval",
            run: () => decide(agent.id, false),
          }
        : {
            title: "Reject this agent?",
            text: "They will stay hidden from renters until you approve them.",
            confirm: "Reject",
            run: () => decide(agent.id, false),
          });
  };

  const restore = async (id: number) => {
    setBusy(true);
    try {
      await request(`/api/admin/listings/${id}/restore`, {});
      setConfirm(null);
      window.location.reload();
    } catch (e) {
      setDown((e as Error).message);
      setBusy(false);
      setConfirm(null);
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
        <button className="btn outline" onClick={load}>{t("Check now")}</button>
      </section>

      {confirm && (
        <ConfirmDialog
          title={confirm.title}
          text={confirm.text}
          confirm={confirm.confirm}
          busy={busy}
          onCancel={() => { if (!busy) setConfirm(null); }}
          onConfirm={() => { void confirm.run(); }}
        />
      )}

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

          <h2>{t("Agents")}</h2>
          <div className="split"><button className="btn outline" disabled={agentPage === 1 || busy} onClick={() => setAgentPage(p => p - 1)}>{t("Previous")}</button><span>{t("Page")} {agentPage}</span><button className="btn outline" disabled={!moreAgents || busy} onClick={() => setAgentPage(p => p + 1)}>{t("Next")}</button></div>
          <div className="card log">
            {data.agents.map((agent) => {
              const review = hasReview(agent);
              const phoneChanged = review && agent.previousAgentPhone !== agent.agentPhone;
              const photoChanged = review && agent.previousAgentPhoto !== agent.agentPhoto;
              const status = agent.agentApproved ? "Approved" : review ? "Pending reapproval" : "Waiting";
              return (
                <div className="log-row" key={agent.id}>
                  <span className={`tag ${agent.agentApproved ? "green" : "amber"}`}>{t(status)}</span>
                  <span>{agent.name}</span>
                  <small className="muted">{agent.email}</small>
                  <span>{t("Phone number")}: {agent.agentPhone}</span>
                  {phoneChanged && <span>{t("Previous phone number")}: {agent.previousAgentPhone}</span>}
                  {(photoChanged || agent.agentPhoto) && (
                    <div className="review-pair">
                      {photoChanged && (
                        <figure>
                          <small className="muted">{t("Previous photo")}</small>
                          <Avatar id={agent.id} photo={agent.previousAgentPhoto} agent />
                        </figure>
                      )}
                      <figure>
                        <small className="muted">{t(photoChanged ? "Updated photo" : "Profile photo")}</small>
                        <Avatar id={agent.id} photo={agent.agentPhoto} agent />
                      </figure>
                    </div>
                  )}
                  <Link to={`/agents/${agent.id}`}>{t("View profile")}</Link>
                  <div className="admin-actions">
                    {!agent.agentApproved && (
                      <button className="btn outline small" onClick={() => decide(agent.id, true)}>
                        {t(review ? "Approve update" : "Approve")}
                      </button>
                    )}
                    <button className="btn outline small" onClick={() => askReject(agent)}>
                      {t(review ? "Reject update" : agent.agentApproved ? "Remove approval" : "Reject")}
                    </button>
                  </div>
                </div>
              );
            })}
            {!data.agents.length && <p className="muted center">No agents have registered.</p>}
          </div>

          <h2>{t("Deleted listings")}</h2>
          <div className="card log">
            {deleted?.map((listing) => (
              <div className="log-row" key={listing.id}>
                <span className="tag">{t("Deleted")}</span>
                <span>{listing.title}</span>
                <small className="muted">
                  {listing.township?.name}
                  {listing.deletedAt ? ` · ${new Date(listing.deletedAt).toLocaleString()}` : ""}
                </small>
                <button
                  className="btn outline small"
                  onClick={() => setConfirm({
                    title: "Restore this listing?",
                    text: "The listing will appear in search and on its page again.",
                    confirm: "Restore",
                    run: () => restore(listing.id),
                  })}
                >
                  {t("Restore")}
                </button>
              </div>
            ))}
            {deleted && !deleted.length && <p className="muted center">{t("No deleted listings.")}</p>}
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
