require("dotenv").config();
const path = require("path");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const prisma = require("./db");

const app = express();
const PORT = Number(process.env.PORT) || 4000;

app.use(
  helmet({
    contentSecurityPolicy: false
  })
);
app.use(
  cors({
    origin: true,
    credentials: true
  })
);
app.use(express.json({ limit: "2mb" }));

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

// Serve static frontend files from repository root without altering frontend
const frontendRoot = path.resolve(__dirname, "..", "..");
app.use(express.static(frontendRoot));

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`LifeSync backend listening on http://localhost:${PORT}`);
  });
}

module.exports = { app, prisma };
