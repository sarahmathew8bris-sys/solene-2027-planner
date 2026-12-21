require("dotenv").config();
const path = require("path");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const prisma = require("./db");
const { ensureCsrfCookie } = require("./middleware/auth");
const authRoutes = require("./routes/auth");
const accountRoutes = require("./routes/account");
const financeRoutes = require("./routes/finance");
const plannerRoutes = require("./routes/planner");

const app = express();
const PORT = Number(process.env.PORT) || 4000;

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
    await prisma.$queryRaw`SELECT 1`;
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

// Serve static frontend files from repository root without altering frontend
const frontendRoot = path.resolve(__dirname, "..", "..");
app.use(express.static(frontendRoot));

// Safe error handler — never leak secrets, stack traces, or credentials
app.use((err, req, res, next) => {
  console.error("Server error:", err.message || "Unexpected error");
  if (res.headersSent) return next(err);
  return res.status(500).json({ error: "Something went wrong. Please try again." });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`LifeSync backend listening on http://localhost:${PORT}`);
  });
}

module.exports = { app, prisma };
