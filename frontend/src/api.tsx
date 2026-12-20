import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import { authorizationHeaders, useAuth } from "./auth";
import { useLocation, useMatch } from "react-router-dom";

export type Status = "AVAILABLE" | "RENTED" | "PENDING_CONFIRMATION";
export type PropertyType = "ROOM" | "APARTMENT" | "HOUSE";
export type Coverage = "AVAILABLE" | "LIMITED_LISTINGS" | "COMING_SOON";

export interface Township { id: number; name: string; coverage: Coverage }

export interface Listing {
  id: number;
  title: string;
  description?: string | null;
  township: Township;
  ward: string;
  address?: string | null;
  propertyType: PropertyType;
  monthlyRent: number;
  deposit?: number | null;
  additionalFees?: string | null;
  bedrooms?: number | null;
  facilities: string[];
  rentalConditions?: string | null;
  contactPhone?: string | null;
  googleMapsUrl?: string | null;
  nearestBusStop?: string | null;
  status: Status;
  isSample?: boolean;
  lastCheckedAt?: string | null;
  photos: { id: number; url: string }[];
}

// Shown only when the backend can't be reached.
const kamayut: Township = { id: 1, name: "Kamayut", coverage: "AVAILABLE" };
const hlaing: Township = { id: 2, name: "Hlaing", coverage: "AVAILABLE" };
const sample = (
  id: number, title: string, township: Township, propertyType: PropertyType,
  monthlyRent: number, status: Status
): Listing => ({ id, title, township, propertyType, monthlyRent, status, ward: "Ward 1", facilities: [], photos: [] });

const sampleTownships = [hlaing, kamayut];
const sampleListings = [
  sample(1, "Apartment near Hledan", kamayut, "APARTMENT", 250000, "AVAILABLE"),
  sample(2, "Room near campus", kamayut, "ROOM", 150000, "PENDING_CONFIRMATION"),
  sample(3, "Studio near Insein Road", hlaing, "APARTMENT", 250000, "AVAILABLE"),
  sample(4, "Room in Hlaing", hlaing, "ROOM", 150000, "PENDING_CONFIRMATION"),
];

const retryDelay = (attempt: number) => Math.min(1000 * 2 ** Math.min(attempt, 5), 30000);

interface Data { listings: Listing[]; townships: Township[]; loading: boolean; offline: boolean; refresh?: () => void }
export const DataContext = createContext<Data>({ listings: [], townships: [], loading: true, offline: false });
export const useData = () => useContext(DataContext);

// Listing pages skip the full list; call this when something there needs it after all.
const LoadAllContext = createContext(() => {});
export const useLoadAll = () => useContext(LoadAllContext);

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`/api${path}`, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`${res.status} ${path}`);
  return (await res.json()).data as T;
}

const LISTING_PAGE_SIZE = 50;
const LISTING_PAGE_LIMIT = 200;

// Follow backend page/limit until the public feed is complete, so search,
// filters, nearby and compare still see every listing.
export async function getAllListings(extra = "", signal?: AbortSignal): Promise<Listing[]> {
  const listings: Listing[] = [];
  for (let page = 1; page <= LISTING_PAGE_LIMIT; page++) {
    const params = new URLSearchParams(extra.startsWith("?") ? extra.slice(1) : extra);
    params.set("page", String(page));
    params.set("limit", String(LISTING_PAGE_SIZE));
    const res = await fetch(`/api/listings?${params}`, {
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(6000)])
        : AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`${res.status} /listings`);
    const body = await res.json() as {
      data: Listing[];
      pagination?: { hasMore?: boolean };
    };
    listings.push(...body.data);
    if (!body.pagination?.hasMore) break;
  }
  return listings;
}

type ListingResult =
  | { status: "loading" | "missing" | "error" }
  | { status: "ready"; listing: Listing; offline: boolean };

export function useListing(id: string | undefined): ListingResult {
  const { user } = useAuth();
  const initial = useData().listings.find((l) => String(l.id) === id);
  const [result, setResult] = useState<ListingResult>(initial ? { status: "ready", listing: initial, offline: false } : { status: "loading" });

  useEffect(() => {
    if (!id || !/^\d+$/.test(id) || !Number.isSafeInteger(Number(id))) {
      setResult({ status: "missing" });
      return;
    }
    const controller = new AbortController();
    let active = true;
    let inFlight = false;
    let offline = false;
    let retryAttempt = 0;
    let retryTimer: number | undefined;
    const clearRetry = () => {
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      retryTimer = undefined;
    };
    const load = async () => {
      if (!active || inFlight) return;
      inFlight = true;
      try {
        const res = await fetch(`/api/listings/${id}`, {
          headers: authorizationHeaders(),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]),
        });
        if (!active || controller.signal.aborted) return;
        if (res.status === 404) {
          setResult({ status: "missing" });
          return;
        }
        if (!res.ok) throw new Error(`Listing request failed (${res.status})`);
        const { data } = await res.json();
        if (!active || controller.signal.aborted) return;
        if (data?.id !== Number(id)) throw new Error("Listing response did not match the requested ID.");
        clearRetry();
        offline = false;
        retryAttempt = 0;
        setResult({ status: "ready", listing: data, offline: false });
      } catch {
        if (!active || controller.signal.aborted) return;
        offline = true;
        const listing = sampleListings.find((sample) => sample.id === Number(id));
        setResult(listing ? { status: "ready", listing, offline: true } : { status: "error" });
        retryTimer = window.setTimeout(() => { void load(); }, retryDelay(retryAttempt++));
      } finally {
        inFlight = false;
      }
    };
    const retryNow = () => {
      if (!offline) return;
      clearRetry();
      void load();
    };
    const retryWhenVisible = () => {
      if (document.visibilityState === "visible") retryNow();
    };
    window.addEventListener("online", retryNow);
    document.addEventListener("visibilitychange", retryWhenVisible);
    void load();
    return () => {
      active = false;
      clearRetry();
      controller.abort();
      window.removeEventListener("online", retryNow);
      document.removeEventListener("visibilitychange", retryWhenVisible);
    };
  }, [id, user?.id]);

  // Hide a previously fetched contact immediately when the viewer signs out.
  return !user && result.status === "ready"
    ? { ...result, listing: { ...result.listing, contactPhone: null } }
    : result;
}

export function DataProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const searchRoute = location.pathname === "/explore" || location.pathname === "/filters" || location.pathname.startsWith("/townships/");
  const propertyRoute = Boolean(useMatch("/app/listing/:id/*"));
  const [data, setData] = useState<Data>({ listings: [], townships: [], loading: true, offline: false });

  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  const [wanted, setWanted] = useState(false);
  const loadAll = useCallback(() => setWanted(true), []);

  useEffect(() => {
    if (propertyRoute && !wanted) return;
    const feedController = new AbortController();
    let active = true;
    let inFlight = false;
    let offline = false;
    let retryAttempt = 0;
    let retryTimer: number | undefined;
    const clearRetry = () => {
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      retryTimer = undefined;
    };
    const load = async () => {
      if (!active || inFlight) return;
      inFlight = true;
      try {
        const [listings, townships] = await Promise.all([searchRoute ? Promise.resolve([] as Listing[]) : getAllListings("", feedController.signal), get<Township[]>("/townships")]);
        if (!active) return;
        clearRetry();
        offline = false;
        retryAttempt = 0;
        setData({ listings, townships, loading: false, offline: false });
      } catch {
        if (active) {
          offline = true;
          setData({ listings: sampleListings, townships: sampleTownships, loading: false, offline: true });
          retryTimer = window.setTimeout(() => { void load(); }, retryDelay(retryAttempt++));
        }
      } finally {
        inFlight = false;
      }
    };
    const retryNow = () => {
      if (!offline) return;
      clearRetry();
      void load();
    };
    const retryWhenVisible = () => {
      if (document.visibilityState === "visible") retryNow();
    };
    window.addEventListener("online", retryNow);
    document.addEventListener("visibilitychange", retryWhenVisible);
    void load();
    return () => {
      active = false;
      clearRetry();
      feedController.abort();
      window.removeEventListener("online", retryNow);
      document.removeEventListener("visibilitychange", retryWhenVisible);
    };
  }, [propertyRoute, wanted, revision, searchRoute]);

  return (
    <LoadAllContext.Provider value={loadAll}>
      <DataContext.Provider value={{ ...data, refresh }}>{children}</DataContext.Provider>
    </LoadAllContext.Provider>
  );
}
