import { useListingSearch } from "../useListingSearch";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useData, type Listing } from "../api";
import { useLang } from "../i18n";
import { Badge, Empty, Icon, ListingCard, Row, Screen, typeLabel } from "../ui";

const coverageText = { AVAILABLE: "Available", LIMITED_LISTINGS: "Limited listings", COMING_SOON: "Coming soon" };

function SearchBox({ value, onChange, onSubmit }: {
  value: string; onChange: (v: string) => void; onSubmit?: () => void;
}) {
  const { t } = useLang();
  return (
    <form className="field" role="search" onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit?.(); }}>
      <Icon name="search" />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)}
        placeholder={t("Search township or listing")} aria-label={t("Search township or listing")} />
    </form>
  );
}

function Results({ listings, heading, sort, onSort, filtersTo = "/filters", pending }: {
  listings: Listing[]; heading: string; sort?: string; onSort?: (value: string) => void; filtersTo?: string; pending?: boolean;
}) {
  const { t } = useLang();
  const { loading } = useData();
  if (pending ?? loading) return <p className="muted center" role="status">Loading rentals…</p>;
  if (!listings.length) {
    return <Empty title="No rentals found" text="Try a different township, monthly budget, or property type."
      action="Change filters" to={filtersTo} />;
  }
  return (
    <>
      <div className="results-heading"><div><h2>{t(heading)}</h2><span role="status">{listings.length} {listings.length === 1 ? "home" : "homes"}</span></div>{onSort && <label className="results-sort">{t("Sort by")}<select aria-label="Sort rentals" value={sort ?? ""} onChange={e => onSort(e.target.value)}><option value="">Recommended</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option></select></label>}</div>
      <div className="grid">{listings.map((l) => <ListingCard key={l.id} listing={l} />)}</div>
    </>
  );
}

function Toolbar({ sort, onSort, filtersTo }: { sort: string; onSort: (value: string) => void; filtersTo: string }) {
  const { t } = useLang();
  return (
    <div className="split">
      <Link className="btn outline" to={filtersTo}>{t("Filters")}</Link>
      <select className="browse-sort" aria-label="Sort rentals" value={sort} onChange={e => onSort(e.target.value)}>
        <option value="">Recommended order</option><option value="low">Rent: low to high</option><option value="high">Rent: high to low</option>
      </select>
    </div>
  );
}

export function Explore() {
  const { t } = useLang();
  const { townships } = useData();
  const [params, setParams] = useSearchParams();
  const get = (k: string) => params.get(k) ?? "";
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    v ? next.set(k, v) : next.delete(k);
    setParams(next, { replace: true });
  };

  const [q, township, min, max, type, sort, status] = ["q", "township", "min", "max", "type", "sort", "status"].map(get);
  const filtered = Boolean(q || township || min || max || type || status);
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries({ q, township, minRent: min, maxRent: max, propertyType: type, sort, status })) {
    if (value) query.set(key, value);
  }
  const search = useListingSearch(query.toString());
  const results = search.listings;
  const budgets = [150000, 250000, 500000, 1000000];
  const advanced = [type && typeLabel[type as keyof typeof typeLabel], min && `From ${Number(min).toLocaleString("en-US")} MMK`].filter(Boolean);

  return (
    <Screen title="Explore housing">
      <section className="explore-search-panel" aria-label="Find a rental">
        <div className="explore-search-row"><SearchBox value={q} onChange={value => set("q", value)} /><Link className="explore-more" to={`/filters?${params}`}><Icon name="filter" size={18} />{t("More filters")}{advanced.length > 0 && <span>{advanced.length}</span>}</Link></div>
        <div className="explore-quick-filters">
          <label>{t("Township")}<select aria-label="Township" value={township} onChange={e => set("township", e.target.value)}><option value="">All townships</option>{townships.map(tw => <option key={tw.id}>{tw.name}</option>)}</select></label>
          <label>{t("Monthly budget")}<select aria-label="Monthly budget" value={max} onChange={e => set("max", e.target.value)}><option value="">Any budget</option>{max && !budgets.includes(Number(max)) && <option value={max}>Up to {Number(max).toLocaleString("en-US")} MMK</option>}{budgets.map(n => <option key={n} value={n}>Up to {n.toLocaleString("en-US")} MMK</option>)}</select></label>
          <label>{t("Availability")}<select aria-label="Availability" value={status} onChange={e => set("status", e.target.value)}><option value="">Any status</option><option value="AVAILABLE">Listed available</option><option value="PENDING_CONFIRMATION">Check with agent</option><option value="RENTED">Rented</option></select></label>
        </div>
        {(filtered || advanced.length > 0) && <div className="explore-active"><span>{advanced.join(" · ") || t("Your filters are applied")}</span><button type="button" onClick={() => setParams({})}>{t("Reset search")}</button></div>}
      </section>
      <nav className="explore-shortcuts" aria-label="Other ways to find a home"><Link to="/nearby"><Icon name="pin" size={16} />{t("Near campus or work")}<span aria-hidden="true">→</span></Link><Link to="/compare"><Icon name="document" size={16} />{t("Compare homes")}<span aria-hidden="true">→</span></Link></nav>
      <p className="rental-disclaimer">{t("Availability can change. Confirm with the agent before visiting.")}</p>
      <Results pending={search.loading && !results.length} listings={results} heading={township ? `${township} rentals` : "Homes in Yangon"} sort={sort} onSort={value => set("sort", value)} filtersTo={`/filters?${params}`} />
      {search.error && <div className="notice" role="alert">{search.error}<button className="btn outline" onClick={search.retry}>Try again</button></div>}
      {search.hasMore && <button className="btn outline" disabled={search.loading} onClick={search.loadMore}>{t(search.loading ? "Loading…" : "Load more rentals")}</button>}
    </Screen>
  );
}

export function Filters() {
  const { t } = useLang();
  const { townships } = useData();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [f, setF] = useState({
    township: params.get("township") ?? "",
    min: params.get("min") ?? "",
    max: params.get("max") ?? "",
    type: params.get("type") ?? "",
  });
  const invalid = Boolean(f.min && f.max && Number(f.min) > Number(f.max));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (invalid) return;
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(f)) value ? next.set(key, value) : next.delete(key);
    navigate(`/explore?${next}`);
  };

  return (
    <Screen title="Search filters" back nav={false} action={<Icon name="filter" />}>
      <form onSubmit={submit} className="stack">
        <div className="card filters">
          <label className="label">{t("Township")}
            <span className="field"><Icon name="pin-muted" />
              <select value={f.township} onChange={(e) => setF({ ...f, township: e.target.value })}>
                <option value="">All townships</option>
                {townships.map((tw) => <option key={tw.id}>{tw.name}</option>)}
              </select>
            </span>
          </label>
          <fieldset>
            <legend>{t("Monthly budget (MMK)")}</legend>
            <div className="split">
              {(["min", "max"] as const).map((k) => (
                <span className="field" key={k}><Icon name="money" />
                  <input type="number" min="0" step="10000" inputMode="numeric"
                    placeholder={k === "min" ? "Min" : "Max"} aria-label={k === "min" ? "Minimum rent" : "Maximum rent"}
                    value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
                </span>
              ))}
            </div>
            {invalid && <p className="error" role="alert">Minimum can’t be more than maximum.</p>}
          </fieldset>
          <label className="label">{t("Property type")}
            <span className="field"><Icon name="down" />
              <select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
                <option value="">Any type</option>
                {Object.entries(typeLabel).map(([v, label]) => <option key={v} value={v}>{t(label)}</option>)}
              </select>
            </span>
          </label>
        </div>
        <button className="btn" disabled={invalid}>{t("Show rentals")}</button>
        <button type="button" className="btn soft" onClick={() => setF({ township: "", min: "", max: "", type: "" })}>
          {t("Reset filters")}
        </button>
      </form>
    </Screen>
  );
}

export function Townships() {
  const { townships, listings } = useData();
  const [q, setQ] = useState("");
  const shown = townships.filter((tw) => tw.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Screen title="Yangon townships">
      <SearchBox value={q} onChange={setQ} />
      <h2>Pilot townships</h2>
      <div className="grid">
        {shown.map((tw) => {
          const count = listings.filter((l) => l.township.id === tw.id).length;
          return (
            <div key={tw.id} className="card township">
              <Row to={`/townships/${encodeURIComponent(tw.name)}`} icon="pin" title={tw.name}
                sub={`Yangon · ${count} ${count === 1 ? "listing" : "listings"}`} />
              <Badge status={tw.coverage} />
            </div>
          );
        })}
      </div>
      {!shown.length && <p className="muted center">No township matches your search.</p>}
    </Screen>
  );
}

export function TownshipListings() {
  const { name = "" } = useParams();
  const { townships } = useData();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("");
  const township = townships.find((tw) => tw.name === name);
  const query = new URLSearchParams({ township: name, ...(q ? { q } : {}), ...(sort ? { sort } : {}) });
  const search = useListingSearch(query.toString());
  const inTownship = search.listings;
  const loading = search.loading;

  if (!loading && !search.error && !inTownship.length) {
    return (
      <Screen title="Township coverage" back>
        <Empty title="Listings coming soon"
          text={`${name} does not have rental listings yet. Browse other townships for current coverage.`}
          action="Explore townships" to="/townships" />
      </Screen>
    );
  }

  return (
    <Screen title={`${name} listings`} back>
      <SearchBox value={q} onChange={setQ} />
      <Toolbar sort={sort} onSort={setSort} filtersTo={`/filters?township=${encodeURIComponent(name)}`} />
      {township?.coverage === "LIMITED_LISTINGS" && <Badge status="LIMITED_LISTINGS" />}
      <Results pending={loading && !inTownship.length} listings={inTownship} heading={`${name} rentals`} />
      {search.error && <div className="notice" role="alert">{search.error}<button className="btn outline" onClick={search.retry}>Try again</button></div>}
      {search.hasMore && <button className="btn outline" disabled={loading} onClick={search.loadMore}>{loading ? "Loading…" : "Load more rentals"}</button>}
    </Screen>
  );
}
