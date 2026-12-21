require("dotenv").config();
const path = require("path");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const prisma = require("./db");
const { ensureCsrfCookie, validateProductionConfig } = require("./middleware/auth");
const authRoutes = require("./routes/auth");
const accountRoutes = require("./routes/account");
const financeRoutes = require("./routes/finance");
const plannerRoutes = require("./routes/planner");

validateProductionConfig();

const app = express();
const PORT = Number(process.env.PORT) || 4000;

if (process.env.NODE_ENV === "production" || process.env.TRUST_PROXY === "1") {
  app.set("trust proxy", 1);
}

app.use(
  helmet({
    contentSecurityPolicy: false
  })
);
const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(",").map((s) => s.trim()).filter(Boolean)
  : [];

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      if (process.env.NODE_ENV !== "production" && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true
  })
);
app.use(express.json({ limit: "2mb" }));
app.use(cookieParser());
app.use(ensureCsrfCookie);

// Health-check endpoint verifying Express and PostgreSQL connectivity
app.get("/api/health", async (req, res) => {
  try {
    await prisma.withReadRetry(() => prisma.$queryRaw`SELECT 1`, { label: "health.check" });
    res.json({
      status: "ok",
      service: "lifesync-backend",
      database: "connected",
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    res.status(503).json({
      status: "error",
      service: "lifesync-backend",
      database: "disconnected",
      error: process.env.NODE_ENV === "development" ? err.message : "Database unavailable"
    });
  }
});

app.use("/api/auth", authRoutes);
app.use("/api/account", accountRoutes);
app.use("/api/finance", financeRoutes);
app.use("/api/planner", plannerRoutes);

// Serve only explicit public frontend assets (never expose backend/, .git/, .env, or package files)
const frontendRoot = path.resolve(__dirname, "..", "..");
app.get("/", (req, res) => res.sendFile(path.join(frontendRoot, "index.html")));
app.get("/index.html", (req, res) => res.sendFile(path.join(frontendRoot, "index.html")));
app.get("/styles.css", (req, res) => res.sendFile(path.join(frontendRoot, "styles.css")));
app.get("/lifesync-standalone.html", (req, res) => res.sendFile(path.join(frontendRoot, "lifesync-standalone.html")));
app.use("/js", express.static(path.join(frontendRoot, "js"), { dotfiles: "ignore" }));
app.use("/assets", express.static(path.join(frontendRoot, "assets"), { dotfiles: "ignore" }));

// Safe error handler — never leak secrets, stack traces, or credentials
app.use((err, req, res, next) => {
  console.error("Server error:", err.message || "Unexpected error");
  if (res.headersSent) return next(err);
  return res.status(500).json({ error: "Something went wrong. Please try again." });
});

let server = null;
let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}; shutting down LifeSync backend gracefully...`);
  try {
    if (server) {
      await new Promise((resolve) => server.close(() => resolve()));
    }
    await prisma.$disconnect();
    process.exit(0);
  } catch (err) {
    console.error("Error during graceful shutdown:", err.message || err);
    process.exit(1);
  }
}

if (require.main === module) {
  server = app.listen(PORT, () => {
    console.log(`LifeSync backend listening on http://localhost:${PORT}`);
  });
  if (!globalThis.__lifesyncSignalsRegistered) {
    globalThis.__lifesyncSignalsRegistered = true;
    process.once("SIGINT", () => shutdown("SIGINT"));
    process.once("SIGTERM", () => shutdown("SIGTERM"));
  }
}

module.exports = { app, prisma, shutdown };
