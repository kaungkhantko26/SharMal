import { useLayoutEffect, useState } from "react";
import { flushSync } from "react-dom";
import { Link, Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { listingPath } from "./paths";
import { Welcome, Language } from "./screens/Onboarding";
import { Explore, Filters, Townships, TownshipListings } from "./screens/Browse";
import { Details, Photos, MapView, Contact } from "./screens/Property";
import { Profile, About, Support, Privacy, SignIn, SignUp, ForgotPassword, ResetPassword } from "./screens/Account";
import { AdminGate } from "./screens/AdminGate";
import { HomePage } from "./screens/Member";
import { Compare } from "./screens/Compare";
import { Roommates } from "./screens/Roommates";
import { Help } from "./screens/Help";
import { AgentProfile, BecomeAgent } from "./screens/Agents";
import { Assistant } from "./screens/Assistant";
import { Pricing } from "./screens/Pricing";
import { Nearby } from "./screens/Nearby";
import { Seo } from "./seo";

// Links shared before the address changed, like /listings/5/map, still work.
function OldListingLink() {
  const { id = "", "*": rest } = useParams();
  const path = /^\d+$/.test(id) ? listingPath(Number(id)) : `/app/listing/${id}`;
  return <Navigate to={rest ? `${path}/${rest}` : path} replace />;
}

export default function App() {
  const location = useLocation();
  // The page on screen. It follows the address inside a view transition, so pages blend into each other.
  const [shown, setShown] = useState(location);
  const { pathname } = shown;
  useLayoutEffect(() => {
    if (location === shown) return;
    const samePage = location.pathname === shown.pathname;
    const show = () => {
      flushSync(() => setShown(location));
      if (!samePage) window.scrollTo(0, 0);
    };
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (samePage || still || !document.startViewTransition) {
      setShown(location);
      if (!samePage) window.scrollTo(0, 0);
    } else {
      document.documentElement.classList.add("vt");
      document.startViewTransition(show);
    }
  }, [location]); // eslint-disable-line react-hooks/exhaustive-deps


  // The key replays the enter animation on every page change.
  return (
    <>
    <Seo />
    <div className="route-view" key={pathname}>
    <Routes location={shown}>
      <Route path="/welcome" element={<Welcome />} />
      <Route path="/language" element={<Language />} />
      <Route path="/" element={<HomePage />} />
      <Route path="/compare" element={<Compare />} />
      <Route path="/roommates" element={<Roommates />} />
      <Route path="/agent-register" element={<BecomeAgent />} />
      <Route path="/agents/:id" element={<AgentProfile />} />
      <Route path="/explore" element={<Explore />} />
      <Route path="/filters" element={<Filters />} />
      <Route path="/townships" element={<Townships />} />
      <Route path="/townships/:name" element={<TownshipListings />} />
      <Route path="/listings/:id/*" element={<OldListingLink />} />
      <Route path="/app/listing/:id" element={<Details />} />
      <Route path="/app/listing/:id/photos" element={<Photos />} />
      <Route path="/app/listing/:id/map" element={<MapView />} />
      <Route path="/app/listing/:id/contact" element={<Contact />} />
      <Route path="/profile" element={<Profile />} />
      <Route path="/admin" element={<AdminGate />} />
      <Route path="/nearby" element={<Nearby />} />
      <Route path="/pricing" element={<Pricing />} />
      <Route path="/help" element={<Help />} />
      <Route path="/about" element={<About />} />
      <Route path="/support" element={<Support />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/signin" element={<SignIn />} />
      <Route path="/signup" element={<SignUp />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="*" element={<main className="screen"><h1>Page not found</h1><p>This address is unavailable.</p><Link to="/explore">Explore housing</Link></main>} />
    </Routes>
    </div>
    {typeof window !== "undefined" && pathname !== "/welcome" && pathname !== "/language" && <Assistant />}
    </>
  );
}
