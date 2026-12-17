import { useEffect } from "react";
import { useLocation } from "react-router-dom";

export const origin = "https://shar-mal.vercel.app";
export const pages: Record<string, [string, string]> = {
  "/": ["Yangon rooms, apartments and houses for rent", "Find a rental in Yangon with Shar Mal. Browse homes by township, monthly rent and commute, compare properties, and contact agents."],
  "/explore": ["Explore Yangon rental homes", "Browse rooms, apartments and houses in Yangon. Filter by township, budget and property type, then compare rent, deposits and facilities."],
  "/townships": ["Browse Yangon rentals by township", "Explore rental housing by Yangon township and check current listing coverage in Hlaing, Kamayut and other areas."],
  "/help": ["Help with renting in Yangon", "Answers about finding and comparing rentals, contacting agents, roommate privacy and using your Shar Mal account."],
  "/about": ["About Shar Mal", "Shar Mal helps people find rental housing near campus or work in Yangon, Myanmar, with township, budget and commute information."],
  "/support": ["Contact Shar Mal support", "Get help with Shar Mal rental listings, your account and reporting incorrect housing information."],
  "/privacy": ["Shar Mal privacy policy", "Learn how Shar Mal handles account information, contact details and roommate privacy."],
  "/pricing": ["Shar Mal planned pricing", "View planned rental promotion and agent subscription options. Paid plans are coming soon; no payments are currently collected."],
};
const utilityTitles: Record<string, string> = {
  "/signin": "Sign in", "/signup": "Create an account", "/profile": "Your profile",
  "/admin": "Admin", "/admin/listings": "Listing workspace", "/compare": "Compare rental homes", "/roommates": "Find a roommate",
  "/filters": "Filter rental homes", "/agent-register": "Become an agent", "/nearby": "Rentals near campus or work",
  "/welcome": "Welcome", "/language": "Choose your language", "/forgot-password": "Reset your password", "/reset-password": "Reset your password",
};
export function metadata(path: string) {
  const entry = pages[path];
  const township = /^\/townships\/([^/]+)$/.exec(path);
  const listing = /^\/app\/listing\/id\d+$/.test(path);
  const title = entry?.[0] ?? (township ? `${decodeURIComponent(township[1])} rentals in Yangon` : listing ? "Rental property details in Yangon" : utilityTitles[path] ?? (/^\/agents\/\d+$/.test(path) ? "Agent profile" : /^\/app\/listing\//.test(path) ? "Rental property" : "Page not found"));
  const description = entry?.[1] ?? (township ? `Browse rental homes in ${decodeURIComponent(township[1])}, Yangon. Compare monthly rent, property types and facilities on Shar Mal.` : "Find and compare rental housing in Yangon with Shar Mal.");
  return { title: `${title} | Shar Mal`, description, url: origin + path, index: Boolean(entry || township || listing) };
}
export function Seo() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    const m = metadata(pathname);
    document.title = m.title;
    const set = (key: string, value: string, property = false) => {
      const attr = property ? "property" : "name";
      let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
      if (!el) { el = document.createElement("meta"); el.setAttribute(attr, key); document.head.append(el); }
      el.content = value;
    };
    set("description", m.description);
    set("robots", m.index && !search ? "index,follow,max-image-preview:large" : "noindex,follow");
    for (const key of ["title", "description", "url"] as const) set(`og:${key}`, m[key], true);
    set("twitter:title", m.title); set("twitter:description", m.description);
    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) { canonical = document.createElement("link"); canonical.rel = "canonical"; document.head.append(canonical); }
    canonical.href = m.url;
    let schema = document.getElementById("seo-schema");
    if (!schema) { schema = document.createElement("script"); schema.id = "seo-schema"; schema.setAttribute("type", "application/ld+json"); document.head.append(schema); }
    const updateSchema = () => { schema!.textContent = JSON.stringify({ "@context": "https://schema.org", "@type": "WebPage", name: m.title, description: m.description, url: m.url, isPartOf: { "@type": "WebSite", name: "Shar Mal", url: origin } }); };
    updateSchema();
    const controller = new AbortController();
    const listing = /^\/app\/listing\/id(\d+)$/.exec(pathname);
    if (listing) {
      set("robots", "noindex,follow");
      fetch(`/api/listings/${Number(listing[1])}`, { signal: controller.signal })
        .then(async res => { if (!res.ok) return; const { data } = await res.json(); if (controller.signal.aborted || !data || data.isSample) return;
          m.title = `${data.title} in ${data.township.name} | Shar Mal`;
          m.description = `${data.propertyType.toLowerCase()} for rent in ${data.township.name}, Yangon. Monthly rent: ${data.monthlyRent.toLocaleString("en-US")} MMK. Confirm availability with the agent before visiting.`;
          document.title = m.title;
          set("description", m.description); set("og:title", m.title, true); set("og:description", m.description, true); set("twitter:title", m.title); set("twitter:description", m.description);
          set("robots", search ? "noindex,follow" : "index,follow,max-image-preview:large"); updateSchema();
        }).catch(() => {});
    }
    return () => controller.abort();
  }, [pathname, search]);
  return null;
}
