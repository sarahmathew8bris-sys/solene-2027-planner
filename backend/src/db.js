const { PrismaClient } = require("@prisma/client");

const TRANSIENT_CODES = new Set(["P1001", "P1017", "P2024"]);
const TRANSIENT_MSG_RE =
  /E57P01|terminating connection due to administrator command|Server has closed the connection|ConnectionReset|ECONNRESET|ETIMEDOUT/i;

function createClient() {
  return new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"]
  });
}

const prisma =
  process.env.NODE_ENV === "production"
    ? createClient()
    : (globalThis.__lifesyncPrisma || (globalThis.__lifesyncPrisma = createClient()));

function isTransientConnectionError(err) {
  if (!err) return false;
  if (err.code && TRANSIENT_CODES.has(String(err.code))) return true;
  const msg = String(err.message || "");
  return TRANSIENT_MSG_RE.test(msg);
}

/**
 * Bounded retry (max 1 retry) strictly for idempotent read-only DB operations.
 * Never use for writes, transactions, or mutations.
 */
async function withReadRetry(fn, { label = "read" } = {}) {
  try {
    return await fn();
  } catch (err) {
    if (!isTransientConnectionError(err)) {
      throw err;
    }
    const code = err.code ? String(err.code) : "transient";
    console.warn(`Transient DB connection error during ${label} (${code}); retrying once.`);
    const delayMs = 80 + Math.floor(Math.random() * 60);
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return await fn();
  }
}

prisma.isTransientConnectionError = isTransientConnectionError;
prisma.withReadRetry = withReadRetry;

module.exports = prisma;
