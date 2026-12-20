import { Link, useNavigate } from "react-router-dom";
import type { FormEvent } from "react";
import { useData } from "../api";
import { useLang } from "../i18n";
import { Icon } from "../ui";

export function HomeSearch() {
  const { townships, listings, loading, offline } = useData();
  const { t } = useLang();
  const navigate = useNavigate();
  const real = listings.filter(l => !l.isSample && l.status !== "RENTED");
  const covered = new Set(real.map(l => l.township.name)).size;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const params = new URLSearchParams();
    for (const name of ["q", "township", "max"]) {
      const value = String(values.get(name) ?? "").trim();
      if (value) params.set(name, value);
    }
    navigate(`/explore${params.size ? `?${params}` : ""}`);
  };
  return (
    <section className="home-search" aria-labelledby="home-search-title">
      <div className="home-search-heading"><div><span className="workspace-kicker">{t("Your next chapter")}</span><h2 id="home-search-title">{t("A place that fits your life.")}</h2></div><p>{loading ? t("Explore Yangon, one neighbourhood at a time.") : offline ? t("Explore sample homes while we reconnect.") : `${real.length} ${real.length === 1 ? "rental" : "rentals"} · ${covered} ${covered === 1 ? "township" : "townships"}`}</p></div>
      <form action="/explore" method="get" onSubmit={submit} role="search" className="home-search-form">
        <label><span>{t("What are you looking for?")}</span><div><Icon name="search" size={20} /><input name="q" type="search" placeholder={t("A home, an area, a fresh start…")} /></div></label>
        <label><span>{t("Township")}</span><select name="township" defaultValue=""><option value="">{t("Any township")}</option>{townships.map(tw => <option key={tw.id}>{tw.name}</option>)}</select></label>
        <label><span>{t("Monthly budget")}</span><select name="max" defaultValue=""><option value="">{t("Any budget")}</option>{[150000, 250000, 500000, 1000000].map(n => <option key={n} value={n}>Up to {n.toLocaleString("en-US")} MMK</option>)}</select></label>
        <button className="btn" type="submit">{t("Find a home")}<Icon name="search" size={18} /></button>
      </form>
      <div className="home-search-areas"><span>{t("Start with a neighbourhood")}</span>{townships.slice(0, 4).map(tw => <Link key={tw.id} to={`/explore?township=${encodeURIComponent(tw.name)}`}>{tw.name}<span aria-hidden="true">→</span></Link>)}</div>
    </section>
  );
}
