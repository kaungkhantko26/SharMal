import express from "express";
import operationsRoutes from "./routes/operations.routes";
import cors from "cors";
import morgan from "morgan";

import listingRoutes from "./routes/listing.routes";
import authRoutes from "./routes/auth.routes";
import adminRoutes from "./routes/admin.routes";
import reportRoutes from "./routes/report.routes";
import agentRoutes from "./routes/agent.routes";
import roommateRoutes from "./routes/roommate.routes";
import assistantRoutes from "./routes/assistant.routes";
import { errorHandler } from "./middlewares/error.middleware";

// The Express builder reads this export. Top-level vercel.json regions were not applied:
// production stayed in iad1 while Neon is in Singapore (ap-southeast-1 / sin1).
export const config = {
  preferredRegion: "sin1",
  regions: ["sin1"],
};

const app = express();

// On Vercel the client address arrives through a proxy; the sign-in limit needs the real one.
if (process.env.VERCEL) app.set("trust proxy", 1);

app.disable("x-powered-by");
app.use((req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
  });
  next();
});

app.use(
  cors({
    origin:
      process.env.FRONTEND_URL ||
      "http://localhost:5173",
  })
);

// An agent profile carries a photo, so it may be larger than other requests.
app.use("/api/agents/me", express.json({ limit: "120kb" }));
app.use("/api/auth/me/photo", express.json({ limit: "120kb" }));
app.use("/api/assistant", express.json({ limit: "24kb" }));
// Listing descriptions and up to ten image URLs need more room than auth requests.
app.use("/api/admin/listings", express.json({ limit: "48kb" }));
app.use(express.json({ limit: "10kb" }));
app.use(morgan("dev"));
// API responses are not cached unless explicitly allowed.
app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.get(["/health", "/api/health"], (req, res) => {
  res.set("Cache-Control", "no-store");
  res.status(200).json({
    status: "ok",
    service: "SharMal Backend",
  });
});

app.use("/api", operationsRoutes);

// Account responses are private and must never be cached.
app.use("/api/auth", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
}, authRoutes);

app.use("/api/admin", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
}, adminRoutes);

app.use("/api/roommates", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
}, roommateRoutes);

app.use("/api/reports", reportRoutes);

app.use("/api/assistant", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
}, assistantRoutes);

app.use("/api/agents", agentRoutes);

// Listing detail stays uncached so a hide, restore or edit is visible immediately.
// The public listing feed overrides this with a short CDN cache after confirming
// the response is not personalized.
app.use("/api/listings", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

app.use("/api", listingRoutes);

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "Route not found",
  });
});

app.use(errorHandler);

export default app;