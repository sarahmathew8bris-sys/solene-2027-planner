# LifeSync

**Your life, organized in one place.**

LifeSync is a calm, minimal digital planner and personal sanctuary combining daily planning, routines, wellness & supplement tracking, books, goals, AI brain dumps, and a full financial tracker—backed by PostgreSQL and Prisma ORM.

---

## Tech Stack

- **Frontend:** Vanilla HTML, CSS, and JavaScript (no framework, no build step)
- **Backend:** Node.js + Express
- **Database & ORM:** PostgreSQL (Neon) + Prisma ORM
- **Authentication:** `bcryptjs` password hashing, server-side PostgreSQL sessions, `HttpOnly` cookies, double-submit CSRF protection, and `express-rate-limit`

---

## Project Structure

```text
├── index.html                  # Main SPA shell (auth + planner views)
├── styles.css                  # Cream, blush, rose, sage & warm brown design system
├── lifesync-standalone.html    # Standalone single-file local reference snapshot
├── assets/
│   └── hero-blush.jpg          # Dashboard hero artwork
├── js/
│   ├── store.js                # State helpers, date/currency formatters, legacy seed reference
│   ├── ai.js                   # Client-side brain dump parser, auto-organizer & voice input
│   ├── views.js                # Pure HTML template renderers for all modules
│   ├── auth.js                 # Cookie-based auth UI & CSRF-aware API client
│   ├── migration.js            # User-scoped localStorage cache & safe legacy migration audit
│   └── app.js                  # Application controller, modals & event wiring
└── backend/
    ├── .env.example            # Environment variable template (never commit .env)
    ├── package.json
    ├── prisma/
    │   ├── schema.prisma       # PostgreSQL schema
    │   └── migrations/         # Prisma migration history
    └── src/
        ├── db.js               # PrismaClient singleton
        ├── server.js           # Express app, security headers, CORS, health check & static serving
        ├── middleware/
        │   └── auth.js         # Session auth, CSRF protection & cookie helpers
        └── routes/
            ├── auth.js         # /api/auth/* (register, login, logout, me)
            ├── account.js      # /api/account/preferences
            ├── finance.js      # /api/finance/* (transactions, budgets, savings, bills)
            └── planner.js      # /api/planner/* (tasks, routines, goals, books, health, dumps, notes, migration)
```

---

## Local Setup & Running

### 1. Configure Environment Variables

Copy `backend/.env.example` to `backend/.env` and fill in your Neon PostgreSQL connection string and a strong random `SESSION_SECRET`:

```powershell
cd backend
copy .env.example .env
```

### 2. Install Dependencies & Run Database Migrations

```powershell
cd backend
npm install
npx prisma generate
npx prisma migrate deploy
```

For local schema development:

```powershell
npx prisma migrate dev
```

### 3. Start the Server

```powershell
cd backend
npm start
```

Open `http://localhost:4000` in your browser. Verify database connectivity at `http://localhost:4000/api/health`.
