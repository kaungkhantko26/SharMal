import { useEffect, useState } from "react";
import { useData, type Listing } from "./api";

export function useListingSearch(query: string) {
  const seed = useData().listings;
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState(() => {
    // The build-time renderer already supplies inventory. Keep crawlable first-page
    // content; browser navigation always uses the filtered API instead.
    const params = new URLSearchParams(query);
    const rows = typeof window === "undefined" ? seed.filter(listing =>
      !params.get("township") || listing.township.name === params.get("township")) : [];
    return { query, listings: rows.slice(0, 24) as Listing[], loading: typeof window !== "undefined", hasMore: rows.length > 24, error: "" };
  });
  useEffect(() => { setPage(1); }, [query]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setState(s => ({ ...s, loading: true, error: "" }));
      try {
        const params = new URLSearchParams(query);
        params.set("page", String(page)); params.set("limit", "24");
        const response = await fetch(`/api/listings?${params}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        });
        if (!response.ok) throw new Error("Could not load rentals. Try again.");
        const body = await response.json();
        if (!controller.signal.aborted) setState(s => ({
          query, listings: page === 1 || s.query !== query ? body.data : [...s.listings, ...body.data],
          loading: false, hasMore: Boolean(body.pagination?.hasMore), error: "",
        }));
      } catch (error) {
        if (!controller.signal.aborted) setState(s => ({ ...s, query, listings: s.query === query ? s.listings : [], loading: false, error: (error as Error).message }));
      }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, page, retry]);
  return { ...state, listings: state.query === query ? state.listings : [],
    loading: state.query !== query || state.loading, loadMore: () => {
      if (state.loading) return;
      setState(s => ({ ...s, loading: true }));
      if (state.error) setRetry(n => n + 1); else setPage(p => p + 1);
    }, retry: () => setRetry(n => n + 1) };
}
