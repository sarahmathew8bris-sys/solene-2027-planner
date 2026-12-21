/* ==========================================================================
   LifeSync — Cookie-Based Authentication UI & Session Client
   ========================================================================== */

(function (global) {
  const esc = global.LifeSyncStore.escapeHTML;

  function getCookie(name) {
    const prefix = `${name}=`;
    const parts = (document.cookie || "").split("; ");
    for (const part of parts) {
      if (part.startsWith(prefix)) {
        return decodeURIComponent(part.slice(prefix.length));
      }
    }
    return "";
  }

  async function apiRequest(url, options = {}) {
    const method = (options.method || "GET").toUpperCase();
    const headers = { ...(options.headers || {}) };
    if (options.body && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
      const csrf = getCookie("lifesync_csrf");
      if (csrf) headers["X-CSRF-Token"] = csrf;
    }

    const res = await fetch(url, {
      ...options,
      method,
      headers,
      credentials: "include"
    });

    let data = null;
    const ct = res.headers.get("content-type") || "";
    if (ct.includes("application/json")) {
      data = await res.json().catch(() => null);
    }

    if (!res.ok) {
      const err = new Error(data?.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }

    return data;
  }

  const state = {
    mode: "login", // "login" | "register"
    loading: false,
    error: "",
    user: null,
    preferences: null,
    onAuthenticated: null,
    onLoggedOut: null
  };

  function renderAuthScreen() {
    const root = document.getElementById("auth-shell");
    if (!root) return;

    const isRegister = state.mode === "register";
    root.innerHTML = `
      <section class="auth-card" aria-label="${isRegister ? "Create LifeSync account" : "Sign in to LifeSync"}">
        <div class="auth-brand">
          <span class="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round">
              <path d="M16 5c4 4 7 8 7 13a7 7 0 0 1-14 0c0-5 3-9 7-13Z" />
              <path d="M16 11v14" />
              <path d="M16 16c-2.2 0-4-1.6-4.5-3.5" />
              <path d="M16 19c2.2 0 4-1.6 4.5-3.5" />
            </svg>
          </span>
          <span class="brand-text">
            <span class="brand-name">LifeSync</span>
            <span class="brand-sub">Your life, organized</span>
          </span>
        </div>

        <h1 class="auth-title">${isRegister ? "Create your <em>sanctuary</em>" : "Welcome back to <em>calm</em>"}</h1>
        <p class="auth-subtitle">
          ${isRegister
            ? "Your life, organized in one place — planning, routines, wellness, and finances."
            : "Your life, organized in one place. Sign in to open your planner and financial tracker."}
        </p>

        <div class="tabs mt-3 mb-2" style="width:100%;display:grid;grid-template-columns:1fr 1fr" role="tablist" aria-label="Authentication mode">
          <button class="tab-btn ${!isRegister ? "active" : ""}" type="button" data-auth-mode="login" ${state.loading ? "disabled" : ""}>Sign In</button>
          <button class="tab-btn ${isRegister ? "active" : ""}" type="button" data-auth-mode="register" ${state.loading ? "disabled" : ""}>Create Account</button>
        </div>

        <form id="auth-form" class="form-stack mt-2" novalidate>
          ${state.error ? `<div class="auth-error" role="alert">${esc(state.error)}</div>` : ""}

          ${isRegister ? `
            <label class="field">
              <span class="field-label">Your name</span>
              <input class="input" type="text" name="name" autocomplete="name" required placeholder="e.g. Maya" ${state.loading ? "disabled" : ""} />
            </label>
          ` : ""}

          <label class="field">
            <span class="field-label">Email address</span>
            <input class="input" type="email" name="email" autocomplete="email" required placeholder="you@example.com" ${state.loading ? "disabled" : ""} />
          </label>

          <label class="field">
            <span class="field-label">Password</span>
            <input class="input" type="password" name="password" autocomplete="${isRegister ? "new-password" : "current-password"}" required minlength="8" placeholder="${isRegister ? "At least 8 characters" : "Enter your password"}" ${state.loading ? "disabled" : ""} />
          </label>

          ${isRegister ? `
            <label class="field">
              <span class="field-label">Confirm password</span>
              <input class="input" type="password" name="confirmPassword" autocomplete="new-password" required minlength="8" placeholder="Re-enter your password" ${state.loading ? "disabled" : ""} />
            </label>
          ` : ""}

          <button class="btn btn-primary mt-1" style="width:100%" type="submit" ${state.loading ? "disabled" : ""}>
            ${state.loading
              ? (isRegister ? "Creating account…" : "Signing in…")
              : (isRegister ? "Create Account" : "Sign In")}
          </button>
        </form>

        <p class="text-xs text-muted mt-3" style="text-align:center">
          ${isRegister
            ? `Already have an account? <button type="button" class="text-secondary" style="text-decoration:underline;font-weight:500" data-auth-mode="login">Sign in</button>`
            : `New to LifeSync? <button type="button" class="text-secondary" style="text-decoration:underline;font-weight:500" data-auth-mode="register">Create an account</button>`}
        </p>
      </section>
    `;

    root.querySelectorAll("[data-auth-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (state.loading) return;
        state.mode = btn.dataset.authMode;
        state.error = "";
        renderAuthScreen();
      });
    });

    const form = document.getElementById("auth-form");
    if (form) {
      form.addEventListener("submit", handleAuthSubmit);
    }
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    if (state.loading) return;

    const fd = new FormData(e.target);
    const email = String(fd.get("email") || "").trim();
    const password = String(fd.get("password") || "");

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      state.error = "Please enter a valid email address.";
      renderAuthScreen();
      return;
    }

    if (state.mode === "register") {
      const name = String(fd.get("name") || "").trim();
      const confirmPassword = String(fd.get("confirmPassword") || "");
      if (!name) {
        state.error = "Please enter your name.";
        renderAuthScreen();
        return;
      }
      if (password.length < 8) {
        state.error = "Password must be at least 8 characters.";
        renderAuthScreen();
        return;
      }
      if (password !== confirmPassword) {
        state.error = "Passwords do not match.";
        renderAuthScreen();
        return;
      }

      state.loading = true;
      state.error = "";
      renderAuthScreen();

      try {
        const res = await apiRequest("/api/auth/register", {
          method: "POST",
          body: JSON.stringify({ name, email, password, confirmPassword })
        });
        state.user = res.user;
        state.preferences = res.preferences || null;
        state.loading = false;
        showApp();
        state.onAuthenticated?.(res);
      } catch (err) {
        state.loading = false;
        state.error = err.message || "Could not create account.";
        renderAuthScreen();
      }
      return;
    }

    if (!password) {
      state.error = "Please enter your password.";
      renderAuthScreen();
      return;
    }

    state.loading = true;
    state.error = "";
    renderAuthScreen();

    try {
      const res = await apiRequest("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password })
      });
      state.user = res.user;
      state.preferences = res.preferences || null;
      state.loading = false;
      showApp();
      state.onAuthenticated?.(res);
    } catch (err) {
      state.loading = false;
      state.error = err.message || "Invalid email or password.";
      renderAuthScreen();
    }
  }

  function showAuth(message = "") {
    const authShell = document.getElementById("auth-shell");
    const appShell = document.getElementById("app-shell");
    if (appShell) appShell.hidden = true;
    if (authShell) authShell.hidden = false;
    if (message) state.error = message;
    renderAuthScreen();
  }

  function showApp() {
    const authShell = document.getElementById("auth-shell");
    const appShell = document.getElementById("app-shell");
    if (authShell) {
      authShell.hidden = true;
      authShell.innerHTML = "";
    }
    if (appShell) appShell.hidden = false;
  }

  async function checkSession() {
    try {
      const res = await apiRequest("/api/auth/me", { method: "GET" });
      state.user = res.user;
      state.preferences = res.preferences || null;
      return res;
    } catch (err) {
      state.user = null;
      state.preferences = null;
      if (err.status === 401) return null;
      throw err;
    }
  }

  async function logout() {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } catch {
      // Clear client state even if session was already expired
    }
    state.user = null;
    state.preferences = null;
    state.mode = "login";
    state.error = "";
    showAuth();
    state.onLoggedOut?.();
  }

  async function boot({ onAuthenticated, onLoggedOut } = {}) {
    state.onAuthenticated = onAuthenticated || null;
    state.onLoggedOut = onLoggedOut || null;

    if (global.location.protocol === "file:") {
      showAuth("Please open LifeSync through the backend server (e.g. http://localhost:4000) to sign in.");
      return;
    }

    try {
      const session = await checkSession();
      if (session && session.user) {
        showApp();
        state.onAuthenticated?.(session);
      } else {
        showAuth();
      }
    } catch {
      showAuth("Unable to reach the LifeSync server. Please check that the backend is running.");
    }
  }

  global.LifeSyncAuth = {
    boot,
    logout,
    checkSession,
    apiRequest,
    showAuth,
    getUser: () => state.user
  };
})(window);
