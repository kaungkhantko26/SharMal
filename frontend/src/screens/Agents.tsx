// Agent profiles, and the form for becoming an agent.
import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { useData } from "../api";
import { request, useAuth } from "../auth";
import { shrinkPhoto } from "../image";
import { useLang } from "../i18n";
import { Avatar, Icon, Screen } from "../ui";
import { AgentSignUp } from "./Account";

export interface Agent {
  id: number; name: string; agentPhone: string | null; agentArea: string | null; agentAbout: string | null;
  agentPhoto: string | null;
  agentApproved: boolean; pendingReapproval?: boolean; createdAt: string; mine?: boolean;
  previousAgentPhone?: string | null; previousAgentPhoto?: string | null;
}

export function AgentProfile() {
  const { t } = useLang();
  const { id } = useParams();
  const { user } = useAuth();
  const [agent, setAgent] = useState<Agent | null>();

  useEffect(() => {
    let active = true;
    setAgent(undefined);
    request(`/api/agents/${id}`).then(value => { if (active) setAgent(value); }).catch(() => { if (active) setAgent(null); });
    return () => { active = false; };
  }, [id, user]);

  if (agent === undefined) return <Screen title="Agent profile" back><p className="muted center" role="status">Loading…</p></Screen>;
  if (!agent) return <Screen title="Agent profile" back><p className="card muted">This agent profile isn’t available.</p></Screen>;

  const phone = agent.agentPhone;
  const number = phone?.replace(/[^\d+]/g, "") ?? "";
  const status = agent.agentApproved ? "Approved agent" : agent.pendingReapproval ? "Pending reapproval" : "Waiting for approval";
  const phoneChanged = agent.previousAgentPhone != null && agent.previousAgentPhone !== agent.agentPhone;
  const photoChanged = (agent.previousAgentPhone != null || agent.previousAgentPhoto != null) && agent.previousAgentPhoto !== agent.agentPhoto;
  return (
    <Screen title="Agent profile" back>
      <section className="card agent-profile">
        <Avatar id={agent.id} photo={agent.agentPhoto} agent />
        <h2>{agent.name}</h2>
        <span className={agent.agentApproved ? "tag green" : "tag amber"}>{t(status)}</span>
        {photoChanged && (
          <div className="review-pair">
            <figure>
              <small className="muted">{t("Previous photo")}</small>
              <Avatar id={agent.id} photo={agent.previousAgentPhoto} agent />
            </figure>
            <figure>
              <small className="muted">{t("Updated photo")}</small>
              <Avatar id={agent.id} photo={agent.agentPhoto} agent />
            </figure>
          </div>
        )}
        <ul className="roommate-facts">
          <li><Icon name="pin" size={18} />{agent.agentArea ?? "Area not provided"}</li>
          {phoneChanged && <li><Icon name="phone" size={18} />{t("Previous phone number")}: {agent.previousAgentPhone}</li>}
          <li><Icon name="phone" size={18} />{phone ?? t(user ? "Phone number unavailable" : "Log in to see phone")}</li>
          <li><Icon name="clock" size={18} />Joined {new Date(agent.createdAt).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</li>
        </ul>
        <p className="muted">{agent.agentAbout ?? "This agent hasn’t added a description yet."}</p>
        {(phone || !user) && (
          <div className="split">
            {phone ? (
              <>
                <a className="btn" href={`tel:${number}`}>Call</a>
                <a className="btn outline" href={`sms:${number}`}>Message</a>
              </>
            ) : (
              <Link className="btn" to="/signin" state={{ from: `/agents/${agent.id}` }}>{t("Sign in")}</Link>
            )}
          </div>
        )}
      </section>
      {agent.mine
        ? <Link className="btn outline" to="/agent-register">Edit my profile</Link>
        : <Link className="btn outline" to="/agent-register">Become an agent</Link>}
    </Screen>
  );
}

// Signed-out visitors create an agent account; signed-in users just add their agent details.
export function BecomeAgent() {
  const { user } = useAuth();
  return user ? <AgentForm id={user.id} isAgent={!!user.agent} /> : <AgentSignUp />;
}

function AgentForm({ id, isAgent }: { id: number; isAgent: boolean }) {
  const { t } = useLang();
  const { townships } = useData();
  const [current, setCurrent] = useState<Agent | null | undefined>(isAgent ? undefined : null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // undefined: unchanged. null: removed.
  const [photo, setPhoto] = useState<string | null>();
  const shown = photo === undefined ? current?.agentPhoto : photo;

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPhoto(await shrinkPhoto(file));
      setError("");
    } catch {
      setError("Couldn’t read that picture. Try a JPG or PNG photo.");
    }
  };

  useEffect(() => {
    if (isAgent) request(`/api/agents/${id}`).then(setCurrent).catch(() => setCurrent(null));
  }, [id, isAgent]);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    try {
      await request("/api/agents/me", { ...Object.fromEntries(new FormData(e.currentTarget)), ...(photo !== undefined && { agentPhoto: photo }) });
      window.location.assign(`/agents/${id}`); // reload so the account shows its new agent status
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  const title = isAgent ? "My agent profile" : "Become an agent";
  if (current === undefined) return <Screen title={title} back><p className="muted center" role="status">Loading…</p></Screen>;

  return (
    <Screen title={title} back>
      {error && <p className="notice" role="alert">{error}</p>}
      <Link className="pricing-link" to="/pricing">See agent plans and pricing →</Link>
      <form className="card roommate-form" onSubmit={submit}>
        <div className="photo-pick">
          <Avatar id={id} photo={shown} agent />
          <label className="btn outline">
            {shown ? "Change photo" : "Add a photo"}
            <input type="file" accept="image/*" className="visually-hidden" onChange={(e) => pickPhoto(e.target.files?.[0])} />
          </label>
          {shown && <button type="button" className="btn outline" onClick={() => setPhoto(null)}>Remove</button>}
        </div>
        <label className="label">Phone number
          <span className="field"><input name="agentPhone" type="tel" required pattern="\+?[0-9 \-]{6,20}" defaultValue={current?.agentPhone ?? ""} placeholder="09 123 456 789" /></span>
        </label>
        <label className="label">Area you cover
          <span className="field"><input name="agentArea" required maxLength={60} list="areas" defaultValue={current?.agentArea ?? ""} placeholder="Kamayut" /></span>
          <datalist id="areas">{townships.map((t) => <option key={t.id} value={t.name} />)}</datalist>
        </label>
        <label className="label">About you
          <textarea name="agentAbout" required minLength={10} maxLength={500} rows={4} defaultValue={current?.agentAbout ?? ""} placeholder="Your experience and the kind of places you help with" />
        </label>
        <p className="muted">{t("Your profile is shown publicly after an admin approves it. Signed-in members can see your phone number.")}</p>
        {isAgent && (
          <p className="notice" role="note">
            {t("Changing your phone number or profile photo requires administrator reapproval. Your verification status may be temporarily affected until the review is completed.")}
          </p>
        )}
        <button className="btn" disabled={busy}>{busy ? "Please wait…" : isAgent ? "Save profile" : "Become an agent"}</button>
      </form>
    </Screen>
  );
}
