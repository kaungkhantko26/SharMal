import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import App from "./App";
import { LangProvider } from "./i18n";
import { AuthProvider } from "./auth";
import { DataContext, type Listing, type Township } from "./api";
export { metadata, pages, origin } from "./seo";
export function render(path: string, listings: Listing[], townships: Township[]) {
  return renderToString(<StaticRouter location={path}><LangProvider><AuthProvider><DataContext.Provider value={{ listings, townships, loading: false, offline: false }}><App /></DataContext.Provider></AuthProvider></LangProvider></StaticRouter>);
}
