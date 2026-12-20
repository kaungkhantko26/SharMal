// The home page.
import { HomeSearch } from "./HomeSearch";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useData } from "../api";
import { useAuth } from "../auth";
import { useLang } from "../i18n";
import type { Agent } from "./Agents";
import { Avatar, Icon, ListingCard, Screen } from "../ui";


const services = [
  { to: "/explore", icon: "search", tone: "blue", title: "Find a home", text: "Search homes by township, property type and budget." },
  { to: "/roommates", icon: "user", tone: "pink", title: "Find a roommate", text: "Share the rent with someone who suits you." },
  { to: "/compare", icon: "document", tone: "yellow", title: "Compare rooms", text: "See prices, bus stops, pros and cons side by side." },
  { to: "/agent-register", icon: "phone", tone: "green", title: "Become an agent", text: "Register to be listed as a rental agent." },
];

const steps: [string, string][] = [
  ["Find your home", "Pick a township, budget and home type."],
  ["Compare", "Weigh up rent, deposit, facilities and bus stops."],
  ["Contact the agent", "Call or message to confirm it’s still free."],
  ["Visit and settle in", "See the place before you pay anything."],
];

const reasons: [string, string, string][] = [
  ["check", "Simple", "Everything you need to find a rental in one place."],
  ["user", "Approved agents", "Agents are listed only after an admin approves them."],
  ["bus", "Easy commute", "See the nearest bus stop when a listing provides it."],
  ["document", "Fits your budget", "Filter and compare by monthly rent."],
];

function TrustedAgents() {
  const { t } = useLang();
  const { user } = useAuth();
  const [agents, setAgents] = useState<Agent[] | null>(null);
  useEffect(() => {
    (async () => {
      const agents: Agent[] = [];
      for (let page = 1; page <= 200; page++) {
        const response = await fetch(`/api/agents?page=${page}&limit=50`);
        if (!response.ok) throw new Error("agents");
        const body = await response.json() as { data: Agent[]; pagination?: { hasMore?: boolean } };
        agents.push(...body.data);
        if (!body.pagination?.hasMore) break;
      }
      setAgents(agents);
    })().catch(() => setAgents([]));
  }, []);
  return (
    <>
      <h2>{t("Trusted agents")}</h2>
      {agents && !agents.length && <div className="card"><p className="muted">{t("No approved agents yet.")}</p></div>}
      <div className="grid">
        {agents?.map((a) => (
          <div className="card agent" key={a.id}>
            <Avatar id={a.id} photo={a.agentPhoto} agent />
            <h3>{a.name}</h3>
            <span className="tag green">✓ {t("Approved agent")}</span>
            {a.agentArea && <p className="muted">{a.agentArea}</p>}
            <Link className="btn outline" to={`/agents/${a.id}`}>{t("View profile")}</Link>
          </div>
        ))}
      </div>
      {!user?.agent && <Link className="btn become-agent" to="/agent-register">{t("Become an agent")}</Link>}
      {user?.agent && <Link className="btn outline become-agent" to={`/agents/${user.id}`}>{t("My agent profile")}</Link>}
    </>
  );
}

export function HomePage() {
  const { t } = useLang();
  const { user } = useAuth();
  const { listings, loading } = useData();
  // Listings marked available by the website appear first.
  const popular = listings
    .filter((l) => l.status !== "RENTED")
    .sort((a, b) => Number(Boolean(a.isSample)) - Number(Boolean(b.isSample)) || Number(b.status === "AVAILABLE") - Number(a.status === "AVAILABLE"))
    .slice(0, 3);

  return (
    <Screen title="Shar Mal">
      {user?.agent === "PENDING" && <p className="notice" role="status">{t("Your agent account is waiting for approval.")}</p>}
      {user?.agent === "PENDING_REAPPROVAL" && <p className="notice" role="status">{t("Your phone number or profile photo is waiting for administrator review. Renters cannot see your agent profile until that review is finished.")}</p>}

      <section className="land-hero">
        <div className="land-text">
          <p className="tagline">{t("New place. Less uncertainty.")}</p>
          <h2>{t("Find your next home in Yangon")}</h2>
          <p className="muted">{t("Browse homes by township, monthly budget, and commute.")}</p>
          <ul className="land-ticks">
            <li><Icon name="check" size={20} />{t("Near campus or work")}</li>
            <li><Icon name="check" size={20} />{t("Everything in one place")}</li>
          </ul>
          <div className="land-actions">
            <Link className="btn" to="/explore">{t("Explore housing")}</Link>
            <Link className="btn outline" to="/nearby">{t("Near my uni or work")}</Link>
          </div>
        </div>
        <div className="land-art"><img src="/figma/room.webp" alt="" /></div>
      </section>

      <HomeSearch />

      <nav className="services" aria-label="Main services">
        {services.map((s) => (
          <Link key={s.to} className={`service ${s.tone}`} to={s.to}>
            <span className="service-icon"><Icon name={s.icon} /></span>
            <h3>{t(s.title)}</h3>
            <p className="muted">{t(s.text)}</p>
            <strong>{t("Get started")} →</strong>
          </Link>
        ))}
      </nav>

      <section className="free-note" aria-label={t("Free to use")}>
        <span className="free-badge">{t("Free")}</span>
        <div>
          <h3>{t("Shar Mal is free to use")}</h3>
          <p className="muted">{t("Searching, comparing and contacting agents costs you nothing.")}</p>
          <Link to="/pricing">{t("Are you a landlord or agent? See advertising prices")} →</Link>
        </div>
      </section>

      <div className="section-head">
        <h2>{t("Popular houses")}</h2>
        <p className="muted">{t("Public listings to explore.")}</p>
      </div>
      {loading && !popular.length && <p className="muted center" role="status">{t("Loading…")}</p>}
      <div className="grid">{popular.map((l) => <ListingCard key={l.id} listing={l} />)}</div>

      <section className="next-step">
        <h2>{t("Ready to take the next step?")}</h2>
        <p>{t("Find your new home or compare your favourites.")}</p>
        <div className="next-actions">
          <Link className="btn" to="/explore">{t("Find a home")}</Link>
          <Link className="btn ghost" to="/compare">{t("Compare rooms")}</Link>
        </div>
      </section>

      <div className="section-head">
        <h2>{t("How Shar Mal Works")}</h2>
        <p className="muted">{t("A simple way to compare rental information with less uncertainty.")}</p>
      </div>
      <ol className="steps">
        {steps.map(([title, text], i) => (
          <li className="card" key={title}><b>{i + 1}</b><h3>{t(title)}</h3><p className="muted">{t(text)}</p></li>
        ))}
      </ol>

      <section className="why">
        <div className="section-head">
          <h2>{t("Your new place. Your new chapter.")}</h2>
          <p className="muted">{t("We make finding a home easier.")}</p>
        </div>
        <div className="why-grid">
          {reasons.map(([icon, title, text]) => (
            <div className="card" key={title}><Icon name={icon} /><h3>{t(title)}</h3><p className="muted">{t(text)}</p></div>
          ))}
        </div>
      </section>

      <TrustedAgents />
    </Screen>
  );
}
