
"use strict";

/* =========================================
   OFFLINE SAVINGS — SHARED ACCOUNT
   ========================================= */

const client = window.supabaseClient;
const $ = (id) => document.getElementById(id);

let currentUser = null;
let currentWallet = null;
let currentProfile = null;
let accountInitialized = false;

/* =========================================
   ПОВІДОМЛЕННЯ
   ========================================= */

function showMessage(text, error = false) {
  const box = $("message");
  if (!box) return;

  box.textContent = text;
  box.className = "message show" + (error ? " error" : "");
}

function clearMessage() {
  const box = $("message");
  if (!box) return;

  box.textContent = "";
  box.className = "message";
}

function setBusy(button, busy, busyText = "ЗАЧЕКАЙ...") {
  if (!button) return;

  if (busy) {
    if (!button.dataset.oldText) {
      button.dataset.oldText = button.textContent;
    }

    button.disabled = true;
    button.textContent = busyText;
  } else {
    button.disabled = false;

    if (button.dataset.oldText) {
      button.textContent = button.dataset.oldText;
      delete button.dataset.oldText;
    }
  }
}

function formatMoney(value, currency) {
  return new Intl.NumberFormat("uk-UA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(Number(value || 0)) +
    (currency === "USD" ? " $" : " ₴");
}

/* =========================================
   ПЕРЕМИКАННЯ СТОРІНОК
   ========================================= */

function openPage(pageId) {
  const target = $(pageId);

  if (!target || !target.classList.contains("page")) {
    showMessage("Не знайдено потрібний розділ.", true);
    return;
  }

  document.querySelectorAll(".account-tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.page === pageId);
  });

  document.querySelectorAll(".page").forEach((page) => {
    page.classList.toggle("active", page.id === pageId);
  });

  clearMessage();
}

document.addEventListener("click", (event) => {
  const element = event.target;
  if (!(element instanceof Element)) return;

  const tab = element.closest(".account-tab");
  if (!tab) return;

  event.preventDefault();
  openPage(tab.dataset.page);
});

/* =========================================
   АВТОРИЗАЦІЯ — ВІКНА
   ========================================= */

function showLogin() {
  $("loginForm")?.classList.remove("hidden");
  $("registerForm")?.classList.add("hidden");

  $("loginTab")?.classList.add("active");
  $("registerTab")?.classList.remove("active");

  clearMessage();
}

function showRegister() {
  $("registerForm")?.classList.remove("hidden");
  $("loginForm")?.classList.add("hidden");

  $("registerTab")?.classList.add("active");
  $("loginTab")?.classList.remove("active");

  clearMessage();
}

function showAccount() {
  $("authPanel")?.classList.add("hidden");
  $("accountPanel")?.classList.remove("hidden");

  if (currentUser) {
    $("userEmail").textContent = currentUser.email || "";
    $("profileEmail").value = currentUser.email || "";

    $("userIdShort").textContent =
      currentUser.id.slice(0, 8) + "…";

    $("createdDate").textContent =
      currentUser.created_at
        ? new Date(currentUser.created_at).toLocaleDateString("uk-UA")
        : "—";
  }

  openPage("profilePage");
}

function showAuth() {
  currentUser = null;
  currentWallet = null;
  currentProfile = null;
  accountInitialized = false;

  $("accountPanel")?.classList.add("hidden");
  $("authPanel")?.classList.remove("hidden");

  $("walletPanel")?.classList.add("hidden");
  $("noWalletPanel")?.classList.remove("hidden");

  $("profileSummary")?.classList.add("hidden");
  $("profileEditForm")?.classList.remove("hidden");

  showLogin();
}

/* =========================================
   ПРОФІЛЬ — ВІДОБРАЖЕННЯ
   ========================================= */

function showProfileSummary() {
  const name = currentProfile?.display_name || "";
  const email = currentUser?.email || "";

  $("profileNameDisplay").textContent = name || "—";
  $("profileEmailDisplay").textContent = email || "—";

  $("profileName").value = name;
  $("profileEmail").value = email;

  $("profileEditForm")?.classList.add("hidden");
  $("profileSummary")?.classList.remove("hidden");
}

function showProfileEditor() {
  $("profileSummary")?.classList.add("hidden");
  $("profileEditForm")?.classList.remove("hidden");

  $("profileName").value =
    currentProfile?.display_name || "";

  $("profileEmail").value =
    currentUser?.email || "";

  clearMessage();
}

async function loadProfile() {
  if (!currentUser) return;

  const { data, error } = await client
    .from("profiles")
    .select("id, display_name, created_at")
    .eq("id", currentUser.id)
    .maybeSingle();

  if (error) throw error;

  if (data) {
    currentProfile = data;
  } else {
    const name =
      currentUser.user_metadata?.display_name ||
      currentUser.email?.split("@")[0] ||
      "";

    const { data: inserted, error: insertError } = await client
      .from("profiles")
      .insert({
        id: currentUser.id,
        display_name: name
      })
      .select()
      .single();

    if (insertError) throw insertError;

    currentProfile = inserted;
  }

  $("welcomeName").textContent =
    currentProfile.display_name || "Мій кабінет";

  showProfileSummary();
}

/* =========================================
   ПРОФІЛЬ — ЗБЕРЕЖЕННЯ
   ========================================= */

async function saveProfile() {
  if (!currentUser) {
    showMessage("Спочатку увійди в акаунт.", true);
    return;
  }

  const name = $("profileName").value.trim();

  if (!name) {
    showMessage("Введи ім'я учасника.", true);
    return;
  }

  const button = $("saveProfileButton");
  setBusy(button, true);

  try {
    const { data, error } = await client
      .from("profiles")
      .upsert({
        id: currentUser.id,
        display_name: name,
        updated_at: new Date().toISOString()
      })
      .select()
      .single();

    if (error) throw error;

    const { error: authError } = await client.auth.updateUser({
      data: {
        display_name: name
      }
    });

    if (authError) throw authError;

    currentProfile = data;

    $("welcomeName").textContent = name;

    showProfileSummary();
    showMessage("Профіль успішно збережено.");

  } catch (error) {
    showMessage(
      "Помилка збереження профілю: " + error.message,
      true
    );
  } finally {
    setBusy(button, false);
  }
}

/* =========================================
   СПІЛЬНИЙ ГАМАНЕЦЬ
   ========================================= */

async function loadWallet() {
  if (!currentUser) return;

  $("walletPanel").classList.add("hidden");
  $("noWalletPanel").classList.remove("hidden");

  currentWallet = null;

  const { data: memberships, error } = await client
    .from("wallet_members")
    .select("wallet_id, joined_at")
    .eq("user_id", currentUser.id)
    .is("left_at", null)
    .order("joined_at", { ascending: true });

  if (error) throw error;

  if (!memberships || memberships.length === 0) return;

  const walletIds = memberships.map((item) => item.wallet_id);

  const { data: wallets, error: walletError } = await client
    .from("shared_wallets")
    .select("id, name, created_at, created_by")
    .in("id", walletIds);

  if (walletError) throw walletError;
  if (!wallets || wallets.length === 0) return;

  currentWallet = wallets[0];

  $("walletName").textContent = currentWallet.name;

  $("noWalletPanel").classList.add("hidden");
  $("walletPanel").classList.remove("hidden");

  await Promise.all([
    loadWalletBalances(),
    loadWalletMembers(),
    loadTransactions()
  ]);
}

/* =========================================
   БАЛАНС
   ========================================= */

async function loadWalletBalances() {
  if (!currentWallet) return;

  const { data, error } = await client
    .from("shared_transactions")
    .select("type, currency, amount")
    .eq("wallet_id", currentWallet.id);

  if (error) throw error;

  let uah = 0;
  let usd = 0;

  (data || []).forEach((item) => {
    const amount = Number(item.amount);
    const sign = item.type === "withdrawal" ? -1 : 1;

    if (item.currency === "UAH") uah += amount * sign;
    if (item.currency === "USD") usd += amount * sign;
  });

  $("balanceUAH").textContent = formatMoney(uah, "UAH");
  $("balanceUSD").textContent = formatMoney(usd, "USD");
}

/* =========================================
   УЧАСНИКИ
   ========================================= */

async function loadWalletMembers() {
  if (!currentWallet) return;

  const box = $("membersList");
  box.textContent = "Завантаження...";

  const { data: members, error } = await client
    .from("wallet_members")
    .select("user_id, joined_at")
    .eq("wallet_id", currentWallet.id)
    .is("left_at", null);

  if (error) throw error;

  if (!members || members.length === 0) {
    box.textContent = "Учасників поки немає.";
    return;
  }

  const ids = members.map((item) => item.user_id);

  const { data: profiles, error: profilesError } = await client
    .from("profiles")
    .select("id, display_name")
    .in("id", ids);

  if (profilesError) throw profilesError;

  const profileMap = new Map(
    (profiles || []).map((item) => [
      item.id,
      item.display_name
    ])
  );

  box.replaceChildren();

  members.forEach((member) => {
    const item = document.createElement("div");
    item.className = "member-item";

    const name = document.createElement("strong");

    name.textContent =
      profileMap.get(member.user_id) ||
      (member.user_id === currentUser.id ? "Я" : "Учасник");

    const small = document.createElement("small");

    small.textContent =
      (member.user_id === currentUser.id ? "Ваш акаунт" : "Учасник") +
      " · з " +
      new Date(member.joined_at).toLocaleDateString("uk-UA");

    item.append(name, small);
    box.append(item);
  });
}

/* =========================================
   ІСТОРІЯ ОПЕРАЦІЙ
   ========================================= */

async function loadTransactions() {
  if (!currentWallet) return;

  const box = $("transactionsList");
  box.replaceChildren();

  const { data, error } = await client
    .from("shared_transactions")
    .select("id, actor_id, type, currency, amount, comment, created_at")
    .eq("wallet_id", currentWallet.id)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw error;

  if (!data || data.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "Операцій поки немає";
    box.append(empty);
    return;
  }

  const ids = [
    ...new Set(data.map((item) => item.actor_id).filter(Boolean))
  ];

  let profiles = [];

  if (ids.length) {
    const result = await client
      .from("profiles")
      .select("id, display_name")
      .in("id", ids);

    if (result.error) throw result.error;
    profiles = result.data || [];
  }

  const profileMap = new Map(
    profiles.map((item) => [
      item.id,
      item.display_name
    ])
  );

  data.forEach((transaction) => {
    const row = document.createElement("div");
    row.className = "transaction-item";

    const left = document.createElement("div");

    const title = document.createElement("strong");
    title.textContent =
      transaction.type === "deposit" ? "Поповнення" : "Зняття";

    const small = document.createElement("small");

    const author =
      profileMap.get(transaction.actor_id) ||
      (transaction.actor_id === currentUser.id ? "Я" : "Учасник");

    small.textContent =
      author +
      " · " +
      new Date(transaction.created_at).toLocaleString("uk-UA") +
      (transaction.comment ? " · " + transaction.comment : "");

    left.append(title, small);

    const amount = document.createElement("span");
    const positive = transaction.type === "deposit";

    amount.className = "amount " + (positive ? "positive" : "negative");

    amount.textContent =
      (positive ? "+" : "−") +
      formatMoney(transaction.amount, transaction.currency);

    row.append(left, amount);
    box.append(row);
  });
}

/* =========================================
   СТВОРЕННЯ ГАМАНЦЯ
   ========================================= */

async function createWallet() {
  const name = $("newWalletName").value.trim();

  if (!name) {
    showMessage("Введи назву гаманця.", true);
    return;
  }

  const button = $("createWalletButton");
  setBusy(button, true);

  try {
    const { error } = await client.rpc("create_shared_wallet", {
      wallet_name: name
    });

    if (error) throw error;

    await loadWallet();

    if (!currentWallet) {
      throw new Error("Не вдалося завантажити створений гаманець.");
    }

    $("newWalletName").value = "";
    showMessage("Спільний гаманець створено.");

  } catch (error) {
    showMessage("Помилка створення: " + error.message, true);
  } finally {
    setBusy(button, false);
  }
}

/* =========================================
   ЗАПРОШЕННЯ
   ========================================= */

function extractInviteToken(data) {
  if (typeof data === "string") return data;

  if (Array.isArray(data)) {
    if (data.length === 1) return extractInviteToken(data[0]);
    return "";
  }

  if (data && typeof data === "object") {
    return (
      data.invite_token ||
      data.token ||
      data.code ||
      data.invite_code ||
      ""
    );
  }

  return "";
}

async function createInvite() {
  if (!currentWallet) {
    showMessage("Спочатку створи гаманець.", true);
    return;
  }

  const button = $("createInviteButton");
  setBusy(button, true);

  try {
    const { data, error } = await client.rpc("create_wallet_invite", {
      target_wallet: currentWallet.id
    });

    if (error) throw error;

    const token = extractInviteToken(data);

    if (!token) {
      throw new Error("Не вдалося отримати код запрошення з Supabase.");
    }

    const url = new URL("./shared.html", window.location.href);
    url.searchParams.set("invite", token);

    $("inviteToken").textContent = token;
    $("inviteLink").value = url.toString();
    $("inviteResult").classList.remove("hidden");

    const qr = $("qrCode");
    qr.replaceChildren();

    if (window.QRCode) {
      new QRCode(qr, {
        text: url.toString(),
        width: 180,
        height: 180,
        correctLevel: QRCode.CorrectLevel.M
      });
    } else {
      qr.textContent = "QR-код недоступний.";
    }

    showMessage("Запрошення створено. Термін дії — 24 години.");

  } catch (error) {
    showMessage("Помилка запрошення: " + error.message, true);
  } finally {
    setBusy(button, false);
  }
}

async function joinWallet(tokenValue) {
  const token = String(tokenValue || "").trim();

  if (!token) {
    showMessage("Введи код запрошення.", true);
    return;
  }

  const button = $("joinWalletButton");
  setBusy(button, true);

  try {
    const { error } = await client.rpc("accept_wallet_invite", {
      invite_token: token
    });

    if (error) throw error;

    await loadWallet();

    if (!currentWallet) {
      throw new Error("Гаманець не з'явився після приєднання.");
    }

    $("inviteCode").value = "";
    openPage("walletPage");
    showMessage("Ти приєднався до спільного гаманця.");

  } catch (error) {
    showMessage("Помилка приєднання: " + error.message, true);
  } finally {
    setBusy(button, false);
  }
}

/* =========================================
   ФІНАНСОВІ ОПЕРАЦІЇ
   ========================================= */

async function saveTransaction() {
  if (!currentWallet || !currentUser) {
    showMessage("Спільний гаманець не відкрито.", true);
    return;
  }

  const type = $("transactionType").value;
  const currency = $("transactionCurrency").value;
  const amount = Number($("transactionAmount").value);
  const comment = $("transactionComment").value.trim();

  if (!Number.isFinite(amount) || amount <= 0) {
    showMessage("Введи коректну суму більше нуля.", true);
    return;
  }

  const button = $("saveTransactionButton");
  setBusy(button, true);

  try {
    const { error } = await client
      .from("shared_transactions")
      .insert({
        wallet_id: currentWallet.id,
        actor_id: currentUser.id,
        operation_id: crypto.randomUUID(),
        type,
        currency,
        amount,
        comment
      });

    if (error) throw error;

    $("transactionAmount").value = "";
    $("transactionComment").value = "";

    await Promise.all([
      loadWalletBalances(),
      loadTransactions()
    ]);

    showMessage("Операцію збережено.");

  } catch (error) {
    showMessage("Помилка операції: " + error.message, true);
  } finally {
    setBusy(button, false);
  }
}

/* =========================================
   БЕЗПЕКА — ЗМІНА ПАРОЛЯ
   ========================================= */

async function changePassword() {
  const password = $("newPassword").value;
  const confirm = $("confirmPassword").value;

  if (password.length < 8) {
    showMessage("Пароль має містити мінімум 8 символів.", true);
    return;
  }

  if (password !== confirm) {
    showMessage("Паролі не збігаються.", true);
    return;
  }

  const button = $("changePasswordButton");
  setBusy(button, true);

  try {
    const { error } = await client.auth.updateUser({
      password
    });

    if (error) throw error;

    $("newPassword").value = "";
    $("confirmPassword").value = "";

    showMessage("Пароль успішно змінено.");

  } catch (error) {
    showMessage("Помилка зміни пароля: " + error.message, true);
  } finally {
    setBusy(button, false);
  }
}

/* =========================================
   КОПІЮВАННЯ ЗАПРОШЕННЯ
   ========================================= */

async function copyInvite() {
  const link = $("inviteLink").value;
  if (!link) return;

  try {
    await navigator.clipboard.writeText(link);
    showMessage("Посилання скопійовано.");
  } catch (error) {
    $("inviteLink").focus();
    $("inviteLink").select();
    showMessage("Виділено посилання. Скопіюй його вручну.");
  }
}

/* =========================================
   ЗАВАНТАЖЕННЯ КАБІНЕТУ
   ========================================= */

async function initializeAccount(user) {
  if (!user) return;

  currentUser = user;
  showAccount();

  try {
    await loadProfile();
    await loadWallet();

    const invite = new URLSearchParams(
      window.location.search
    ).get("invite");

    if (invite && !currentWallet) {
      $("inviteCode").value = invite;
      openPage("walletPage");

      showMessage(
        "Знайдено запрошення. Натисни «Приєднатися до гаманця»."
      );
    }

    accountInitialized = true;

  } catch (error) {
    showMessage(
      "Помилка завантаження кабінету: " + error.message,
      true
    );
  }
}

/* =========================================
   ПОДІЇ ІНТЕРФЕЙСУ
   ========================================= */

function setupInterface() {
  $("loginTab")?.addEventListener("click", showLogin);
  $("registerTab")?.addEventListener("click", showRegister);

  $("editProfileButton")?.addEventListener("click", showProfileEditor);

  $("loginForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!client) {
      showMessage("Supabase не підключений.", true);
      return;
    }

    const button = event.submitter;
    setBusy(button, true);

    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: $("loginEmail").value.trim(),
        password: $("loginPassword").value
      });

      if (error) throw error;

      await initializeAccount(data.user);
      showMessage("Вхід успішний.");

    } catch (error) {
      showMessage("Помилка входу: " + error.message, true);
    } finally {
      setBusy(button, false);
    }
  });

  $("registerForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!client) {
      showMessage("Supabase не підключений.", true);
      return;
    }

    const button = event.submitter;
    setBusy(button, true);

    try {
      const name = $("registerName").value.trim();
      const email = $("registerEmail").value.trim();
      const password = $("registerPassword").value;

      const { data, error } = await client.auth.signUp({
        email,
        password,
        options: {
          data: {
            display_name: name
          }
        }
      });

      if (error) throw error;

      if (data.session && data.user) {
        await initializeAccount(data.user);
        showMessage("Обліковий запис створено.");
      } else {
        showMessage(
          "Перевір пошту та підтвердь адресу, після цього увійди."
        );
        showLogin();
      }

      $("registerForm").reset();

    } catch (error) {
      showMessage("Помилка реєстрації: " + error.message, true);
    } finally {
      setBusy(button, false);
    }
  });

  $("saveProfileButton")?.addEventListener("click", saveProfile);

  $("createWalletButton")?.addEventListener("click", createWallet);

  $("joinWalletButton")?.addEventListener("click", () => {
    joinWallet($("inviteCode").value);
  });

  $("createInviteButton")?.addEventListener("click", createInvite);
  $("copyInviteButton")?.addEventListener("click", copyInvite);
  $("saveTransactionButton")?.addEventListener("click", saveTransaction);
  $("changePasswordButton")?.addEventListener("click", changePassword);

  $("refreshWalletButton")?.addEventListener("click", async () => {
    if (!client || !currentUser) return;

    const button = $("refreshWalletButton");
    setBusy(button, true);

    try {
      await loadWallet();
      showMessage("Дані оновлено.");
    } catch (error) {
      showMessage("Помилка оновлення: " + error.message, true);
    } finally {
      setBusy(button, false);
    }
  });

  $("logoutButton")?.addEventListener("click", async () => {
    if (!client) return;

    const button = $("logoutButton");
    setBusy(button, true);

    try {
      const { error } = await client.auth.signOut();
      if (error) throw error;

      showAuth();
      showMessage("Вихід виконано.");

    } catch (error) {
      showMessage("Помилка виходу: " + error.message, true);
    } finally {
      setBusy(button, false);
    }
  });
}

/* =========================================
   АВТОРИЗАЦІЯ
   ========================================= */

async function initAuth() {
  if (!client) {
    showAuth();
    showMessage("Supabase не підключений. Перевір supabase.js.", true);
    return;
  }

  try {
    const { data, error } = await client.auth.getSession();

    if (error) throw error;

    if (data.session?.user) {
      await initializeAccount(data.session.user);
    } else {
      showAuth();
    }

  } catch (error) {
    showAuth();
    showMessage("Помилка авторизації: " + error.message, true);
  }
}

function startApp() {
  setupInterface();

  if (!client) {
    showAuth();
    showMessage("Не знайдено підключення Supabase. Перевір supabase.js.", true);
    return;
  }

  client.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") {
      showAuth();
    }
  });

  initAuth();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", startApp);
} else {
  startApp();
}

// Повернення на головну сторінку
const backHomeButton = document.getElementById("backHomeButton");

if (backHomeButton) {
  backHomeButton.addEventListener("click", function () {
    window.location.replace(
      new URL("./index.html", window.location.href).href
    );
  });
}

:root {
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color-scheme: dark;

  --bg: #171d19;
  --surface: #202923;
  --surface-2: #29342d;
  --text: #edf0e9;
  --muted: #aab5a9;
  --border: #3a493e;
  --accent: #8caa88;
  --accent-text: #142018;
  --danger: #a84d4d;
  --input: #19221c;
  --shadow: 0 10px 28px rgba(0,0,0,.18);
}

html[data-theme="pink"] {
  color-scheme: light;

  --bg: #f5edf1;
  --surface: #fff9fb;
  --surface-2: #f2dfe8;
  --text: #493541;
  --muted: #896f7d;
  --border: #e6cbd8;
  --accent: #ca83a2;
  --accent-text: #ffffff;
  --danger: #b74d68;
  --input: #fffdfd;
  --shadow: 0 10px 28px rgba(115,65,88,.09);
}

* {
  box-sizing: border-box;
}

html {
  min-height: 100%;
  background: var(--bg);
  transition: background .25s ease;
}

body {
  margin: 0;
  min-height: 100vh;
  background: var(--bg);
  color: var(--text);
  transition: background .25s ease, color .25s ease;
}

button,
input,
select {
  font: inherit;
}

button {
  -webkit-tap-highlight-color: transparent;
}

.app {
  width: min(100% - 28px, 760px);
  margin: 0 auto;
  padding: 18px 0 35px;
}

.hidden {
  display: none !important;
}

.back-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 11px 15px;
  margin-bottom: 20px;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  text-decoration: none;
  cursor: pointer;
}

.main-header {
  display: flex;
  align-items: center;
  gap: 13px;
  margin-bottom: 22px;
}

.brand-mark {
  display: grid;
  place-items: center;
  width: 49px;
  height: 49px;
  flex-shrink: 0;
  background: var(--accent);
  color: var(--accent-text);
  border-radius: 12px;
  font-weight: 900;
  font-size: 19px;
}

.main-header h1 {
  margin: 0;
  font-size: 19px;
  letter-spacing: 1px;
}

.main-header p {
  margin: 4px 0 0;
  color: var(--muted);
  font-size: 10px;
  letter-spacing: 2px;
}

.online-mark {
  margin-left: auto;
  color: var(--accent);
  font-size: 10px;
  white-space: nowrap;
}

.message {
  margin-bottom: 14px;
  color: var(--accent);
  font-size: 13px;
}

.auth-panel,
.panel,
.welcome-card,
.wallet-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 15px;
  box-shadow: var(--shadow);
  transition: background .25s ease, border-color .25s ease;
}

.auth-panel,
.panel {
  padding: 19px;
  margin-bottom: 15px;
}

.welcome-card,
.wallet-card {
  padding: 22px;
  margin-bottom: 16px;
}

.welcome-card h2,
.wallet-card h2 {
  margin: 8px 0;
  font-size: 23px;
}

.section-label {
  color: var(--accent);
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 2px;
}

.section-heading {
  margin: 22px 0 15px;
}

.section-heading h2 {
  margin: 6px 0;
  font-size: 23px;
}

h3 {
  margin: 8px 0 13px;
  font-size: 15px;
  letter-spacing: .4px;
}

.muted,
.wallet-note {
  color: var(--muted);
  font-size: 13px;
  line-height: 1.5;
}

.status-pill {
  display: inline-block;
  margin-top: 9px;
  padding: 7px 10px;
  border-radius: 30px;
  background: var(--surface-2);
  color: var(--accent);
  font-size: 10px;
  font-weight: 800;
}

.tabs,
.account-tabs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0,1fr));
  gap: 8px;
  margin-bottom: 17px;
}

.account-tabs {
  grid-template-columns: repeat(3, minmax(0,1fr));
}

.tab,
.account-tab {
  min-height: 43px;
  border: 1px solid var(--border);
  border-radius: 9px;
  color: var(--muted);
  background: var(--surface);
  font-size: 11px;
  font-weight: 800;
}

.tab.active,
.account-tab.active {
  color: var(--accent-text);
  background: var(--accent);
  border-color: var(--accent);
}

label {
  display: block;
  margin: 15px 0 7px;
  color: var(--muted);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: .6px;
}

input,
select {
  display: block;
  width: 100%;
  min-height: 46px;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: 9px;
  outline: none;
  background: var(--input);
  color: var(--text);
  font-size: 15px;
}

input:focus,
select:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 20%, transparent);
}

input:disabled {
  opacity: .65;
}

.primary-button,
.secondary-button,
.danger-button {
  display: block;
  width: 100%;
  min-height: 46px;
  padding: 12px 15px;
  margin-top: 14px;
  border: 1px solid var(--accent);
  border-radius: 9px;
  background: var(--accent);
  color: var(--accent-text);
  font-size: 12px;
  font-weight: 900;
  letter-spacing: .7px;
  cursor: pointer;
}

.secondary-button {
  color: var(--text);
  background: var(--surface-2);
  border-color: var(--border);
}

.danger-button {
  background: var(--danger);
  border-color: var(--danger);
  color: #fff;
}

.page {
  display: none;
}

.page.active {
  display: block;
  animation: fade .2s ease;
}

@keyframes fade {
  from { opacity: .6; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}

.detail-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 12px 0;
  border-bottom: 1px solid var(--border);
  font-size: 13px;
}

.detail-row:last-child {
  border-bottom: 0;
}

.detail-row span {
  color: var(--muted);
}

.detail-row strong {
  text-align: right;
  overflow-wrap: anywhere;
}

.profile-summary.hidden,
#profileEditForm.hidden {
  display: none !important;
}

.wallet-balance {
  padding: 17px 0;
  border-bottom: 1px solid var(--border);
}

.wallet-balance span {
  display: block;
  color: var(--muted);
  font-size: 10px;
  letter-spacing: 1px;
}

.wallet-balance strong {
  display: block;
  margin-top: 7px;
  font-size: 29px;
  overflow-wrap: anywhere;
}

.secondary-balance strong {
  font-size: 23px;
}

.wallet-note {
  margin-bottom: 0;
}

.separator {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 22px 0;
  color: var(--muted);
  font-size: 10px;
}

.separator::before,
.separator::after {
  content: "";
  flex: 1;
  height: 1px;
  background: var(--border);
}

.members-list,
.transactions-list {
  display: grid;
  gap: 9px;
}

.empty-state {
  padding: 18px;
  color: var(--muted);
  text-align: center;
  border: 1px dashed var(--border);
  border-radius: 10px;
  font-size: 13px;
}

.invite-token {
  display: block;
  margin-top: 10px;
  color: var(--accent);
  overflow-wrap: anywhere;
}

.qr-code {
  display: flex;
  justify-content: center;
  margin: 18px auto;
  padding: 12px;
  width: fit-content;
  background: white;
  border-radius: 9px;
}

.danger-panel {
  border-color: var(--danger);
}

.theme-switcher {
  display: grid;
  grid-template-columns: repeat(2, minmax(0,1fr));
  gap: 12px;
  margin-top: 17px;
}

.theme-option {
  min-width: 0;
  padding: 12px;
  border: 2px solid var(--border);
  border-radius: 13px;
  background: var(--surface-2);
  color: var(--text);
  text-align: left;
  cursor: pointer;
  transition: border-color .2s ease, transform .2s ease;
}

.theme-option.active {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 20%, transparent);
}

.theme-option:active {
  transform: scale(.98);
}

.theme-option strong,
.theme-option small {
  display: block;
}

.theme-option strong {
  margin-top: 12px;
  font-size: 12px;
}

.theme-option small {
  margin-top: 5px;
  color: var(--muted);
  font-size: 10px;
}

.theme-preview {
  display: flex;
  align-items: end;
  gap: 5px;
  height: 65px;
  padding: 9px;
  border-radius: 8px;
}

.theme-preview span {
  flex: 1;
  height: 23px;
  border-radius: 4px;
}

.theme-preview span:nth-child(2) {
  height: 38px;
}

.theme-preview span:nth-child(3) {
  height: 29px;
}

.military-preview {
  background: #171d19;
}

.military-preview span:nth-child(1) {
  background: #52675a;
}

.military-preview span:nth-child(2) {
  background: #87977e;
}

.military-preview span:nth-child(3) {
  background: #29342d;
}

.pink-preview {
  background: #f5edf1;
}

.pink-preview span:nth-child(1) {
  background: #ca83a2;
}

.pink-preview span:nth-child(2) {
  background: #e9b8cb;
}

.pink-preview span:nth-child(3) {
  background: #f2dfe8;
}

footer {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  margin-top: 28px;
  padding: 17px 4px;
  color: var(--muted);
  font-size: 9px;
  letter-spacing: 1.5px;
}

@media (max-width: 420px) {
  .app {
    width: min(100% - 22px, 760px);
  }

  .panel,
  .auth-panel {
    padding: 15px;
  }

  .theme-switcher {
    gap: 8px;
  }

  .theme-option {
    padding: 9px;
  }

  .account-tab {
    font-size: 10px;
  }

  .wallet-balance strong {
    font-size: 25px;
  }
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: .01ms !important;
    transition-duration: .01ms !important;
  }
}
