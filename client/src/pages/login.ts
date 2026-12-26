import { login } from "../main.js";
import { esc } from "../format.js";
import { APP_VERSION } from "../version.js";

export function renderLogin(): void {
  document.getElementById("app")!.innerHTML = `
    <div class="login-page">
      <div class="login-box">
        <h1><img src="/logo.png" alt="Uzhunnungal Traders" width="406" height="224"></h1>
        <p>Coffee · Black Pepper trading management</p>
        <div id="login-error" class="alert error" role="alert" hidden></div>
        <form id="login-form" class="stack">
          <!-- Honeypot anti-bot field (invisible to users, filled by automated bots) -->
          <input type="text" name="hp_field" tabindex="-1" autocomplete="off" aria-hidden="true" class="hp-field">
          <label>Email
            <input required type="email" name="email" placeholder="Enter your email" autocomplete="email">
          </label>
          <label>Password
            <input required type="password" name="password" placeholder="Enter password" autocomplete="current-password">
          </label>
          <button class="btn block" type="submit">Sign In</button>
        </form>
        <p class="app-version">Version ${APP_VERSION}</p>
      </div>
      <!-- The logo's swoosh, enlarged -->
      <svg class="login-swoosh" viewBox="0 0 1440 336" preserveAspectRatio="none" aria-hidden="true">
        <path class="swoosh-leaf" d="M0 176 C 380 330 980 318 1440 0 L 1440 26 C 990 338 370 338 0 176 Z"/>
        <path class="swoosh-clay" d="M0 206 C 370 346 990 344 1440 48 L 1440 122 C 1010 368 360 362 0 206 Z"/>
      </svg>
    </div>
  `;

  const form = document.getElementById("login-form") as HTMLFormElement;
  const errBox = document.getElementById("login-error") as HTMLDivElement;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (errBox) {
      errBox.hidden = true;
      errBox.textContent = "";
    }

    const fd = new FormData(form);
    const hp = (fd.get("hp_field") as string)?.trim();
    if (hp) {
      // Bot detected via honeypot
      if (errBox) {
        errBox.textContent = "Automated submission rejected.";
        errBox.hidden = false;
      }
      return;
    }

    const submitBtn = form.querySelector("button[type=submit]") as HTMLButtonElement;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Signing In...";
    }

    const email = (fd.get("email") as string)?.trim();
    const password = fd.get("password") as string;

    try {
      await login(email, password);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Login failed";
      if (errBox) {
        errBox.textContent = msg;
        errBox.hidden = false;
      }
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Sign In";
      }
    }
  });
}
