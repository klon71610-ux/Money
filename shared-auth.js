
"use strict";

/* =========================================
   OFFLINE SAVINGS — SHARED AUTH
   Сімейний гаманець + історія витрат
   День / Місяць / Рік
   ========================================= */

const client = window.supabaseClient;
const $ = (id) => document.getElementById(id);

let currentUser = null;
let currentWallet = null;
let currentProfile = null;
let accountInitialized = false;

let sharedExpenseHistory = [];
let expenseHistoryPeriod = "day";
let expenseHistoryProfileMap = new Map();

/* =========================================
   КУРС НБУ — USD / UAH
   ========================================= */

const NBU_USD_API =
  "https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?valcode=USD&json";

const NBU_USD_CACHE_KEY = "offline_savings_nbu_usd_rate_v1";

let nbuUsdRate = null;
let nbuUsdDate = null;
let nbuRateLoadPromise = null;

function getLocalDateKey() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function formatNbuDate(value) {
  if (!value) return "Дата невідома";

  const text = String(value);
  const dmy = text.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);

  if (dmy) return `${dmy[1]}.${dmy[2]}.${dmy[3]}`;

  const ymd = text.match(/^(\d{4})(\d{2})(\d{2})$/);

  if (ymd) return `${ymd[3]}.${ymd[2]}.${ymd[1]}`;

  const parsed = new Date(text);

  return Number.isNaN(parsed.getTime())
    ? text
    : parsed.toLocaleDateString("uk-UA");
}

function formatNbuRate(value) {
  return new Intl.NumberFormat("uk-UA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4
  }).format(value);
}

function readNbuRateCache() {
  try {
    const raw = localStorage.getItem(NBU_USD_CACHE_KEY);
    if (!raw) return null;

    const cached = JSON.parse(raw);

    if (
      !cached ||
      !Number.isFinite(Number(cached.rate)) ||
      Number(cached.rate) <= 0
    ) {
      return null;
    }

    return cached;
  } catch (error) {
    console.warn("Не вдалося прочитати кеш курсу НБУ:", error);
    return null;
  }
}

function saveNbuRateCache(rate, date) {
  try {
    localStorage.setItem(
      NBU_USD_CACHE_KEY,
      JSON.stringify({
        rate,
        date,
        fetchedOn: getLocalDateKey()
      })
    );
  } catch (error) {
    console.warn("Не вдалося зберегти курс НБУ:", error);
  }
}

function renderNbuCapitalInfo() {
  const rateElement = $("walletNbuRate");
  const dateElement = $("walletNbuDate");

  if (rateElement) {
    rateElement.textContent = Number.isFinite(nbuUsdRate)
      ? `${formatNbuRate(nbuUsdRate)} ₴`
      : "Курс недоступний";
  }

  if (dateElement) {
    dateElement.textContent = nbuUsdDate
      ? `Офіційний курс НБУ · ${formatNbuDate(nbuUsdDate)}`
      : "Не вдалося отримати курс НБУ";
  }

  renderTotalUsdCapital();
}

async function loadNbuUsdRate() {
  if (nbuRateLoadPromise) return nbuRateLoadPromise;

  nbuRateLoadPromise = (async () => {
    const cached = readNbuRateCache();

    if (cached) {
      nbuUsdRate = Number(cached.rate);
      nbuUsdDate = cached.date || null;
      renderNbuCapitalInfo();
    }

    if (cached?.fetchedOn === getLocalDateKey()) return;

    try {
      const response = await fetch(NBU_USD_API, {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" }
      });

      if (!response.ok) {
        throw new Error(`Помилка API НБУ: ${response.status}`);
      }

      const result = await response.json();

      if (!Array.isArray(result) || !result.length) {
        throw new Error("НБУ не повернув дані про курс USD.");
      }

      const usd = result.find((item) => item.cc === "USD") || result[0];
      const rate = Number(usd.rate);

      if (!Number.isFinite(rate) || rate <= 0) {
        throw new Error("Отримано некоректний курс USD.");
      }

      nbuUsdRate = rate;
      nbuUsdDate = usd.exchangedate || null;

      saveNbuRateCache(nbuUsdRate, nbuUsdDate);
      renderNbuCapitalInfo();

    } catch (error) {
      console.warn("Не вдалося завантажити курс НБУ:", error);
      renderNbuCapitalInfo();
    }
  })();

  try {
    await nbuRateLoadPromise;
  } finally {
    nbuRateLoadPromise = null;
  }
}

function renderTotalUsdCapital() {
  const totalElement = $("walletTotalUSD");
  if (!totalElement) return;

  const uah = Number(window.sharedWalletBalanceUAH || 0);
  const usd = Number(window.sharedWalletBalanceUSD || 0);

  if (!Number.isFinite(nbuUsdRate) || nbuUsdRate <= 0) {
    totalElement.textContent = "—";
    return;
  }

  totalElement.textContent = formatMoney(
    usd + uah / nbuUsdRate,
    "USD"
  );
}

/* =========================================
   ТЕМИ
   ========================================= */

(function () {
  const THEME_KEY = "offline_savings_theme_v1";

  function applyTheme(theme) {
    const selected = theme === "pink" ? "pink" : "military";

    document.documentElement.dataset.theme = selected;

    try {
      localStorage.setItem(THEME_KEY, selected);
    } catch (error) {
      console.warn("Не вдалося зберегти тему:", error);
    }

    document.querySelectorAll("[data-theme-choice]").forEach((button) => {
      const active = button.dataset.themeChoice === selected;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });

    const status = $("themeStatus");

    if (status) {
      status.textContent = selected === "pink"
        ? "Активна рожева тема"
        : "Активна графітова тема";
    }

    const meta = document.querySelector('meta[name="theme-color"]');

    if (meta) {
      meta.content = selected === "pink" ? "#f5edf1" : "#151c18";
    }
  }

  function initializeTheme() {
    let savedTheme = "military";

    try {
      savedTheme = localStorage.getItem(THEME_KEY) || "military";
    } catch (error) {
      console.warn("Не вдалося прочитати тему:", error);
    }

    applyTheme(savedTheme);

    document.querySelectorAll("[data-theme-choice]").forEach((button) => {
      button.addEventListener("click", () => {
        applyTheme(button.dataset.themeChoice);
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeTheme, {
      once: true
    });
  } else {
    initializeTheme();
  }
})();

/* =========================================
   ДОПОМІЖНІ ФУНКЦІЇ
   ========================================= */

function showMessage(message, error = false) {
  const box = $("message");
  if (!box) return;

  box.textContent = message;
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

function getErrorMessage(error) {
  return error?.message || "Невідома помилка";
}

/* =========================================
   ІМЕНА УЧАСНИКІВ
   ========================================= */

function getWalletMemberName(userId, profileMap = new Map()) {
  if (!userId) return "Ім’я не вказано";

  const savedName = profileMap.get(userId);

  if (typeof savedName === "string" && savedName.trim()) {
    return savedName.trim();
  }

  if (userId === currentUser?.id) {
    const ownName =
      currentProfile?.display_name ||
      currentUser?.user_metadata?.display_name ||
      currentUser?.email?.split("@")[0];

    if (ownName && String(ownName).trim()) {
      return String(ownName).trim();
    }
  }

  return "Ім’я не вказано";
}

function createProfileMap(profiles = []) {
  return new Map(
    profiles.map((profile) => [
      profile.id,
      typeof profile.display_name === "string"
        ? profile.display_name.trim()
        : ""
    ])
  );
}

/* =========================================
   НАВІГАЦІЯ КАБІНЕТУ
   ========================================= */

function openPage(pageId) {
  const target = $(pageId);

  if (!target || !target.classList.contains("page")) {
    showMessage("Не знайдено потрібний розділ.", true);
    return;
  }

  document.querySelectorAll(".account-tab").forEach((tab) => {
    const active = tab.dataset.page === pageId;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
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
   ВКЛАДКИ ГАМАНЦЯ
   ========================================= */

function activateWalletTab(tabName) {
  const valid = new Set([
    "members",
    "transactions",
    "expenses",
    "balance",
    "expense-history",
    "transaction-history"
  ]);

  if (!valid.has(tabName)) return;

  document.querySelectorAll("[data-wallet-tab]").forEach((button) => {
    const active = button.dataset.walletTab === tabName;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });

  document.querySelectorAll("[data-wallet-panel]").forEach((panel) => {
    const active = panel.dataset.walletPanel === tabName;
    panel.classList.toggle("active", active);
    panel.hidden = !active;
  });
}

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
    if ($("userEmail")) {
      $("userEmail").textContent = currentUser.email || "";
    }

    if ($("profileEmail")) {
      $("profileEmail").value = currentUser.email || "";
    }

    if ($("userIdShort")) {
      $("userIdShort").textContent = currentUser.id.slice(0, 8) + "…";
    }

    if ($("createdDate")) {
      $("createdDate").textContent = currentUser.created_at
        ? new Date(currentUser.created_at).toLocaleDateString("uk-UA")
        : "—";
    }
  }

  openPage("profilePage");
}

function showAuth() {
  currentUser = null;
  currentWallet = null;
  currentProfile = null;
  accountInitialized = false;
  sharedExpenseHistory = [];
  expenseHistoryProfileMap = new Map();

  window.sharedWalletBalanceUAH = 0;
  window.sharedWalletBalanceUSD = 0;

  if ($("balanceUAH")) {
    $("balanceUAH").textContent = formatMoney(0, "UAH");
  }

  if ($("balanceUSD")) {
    $("balanceUSD").textContent = formatMoney(0, "USD");
  }

  renderTotalUsdCapital();

  $("accountPanel")?.classList.add("hidden");
  $("authPanel")?.classList.remove("hidden");
  $("walletPanel")?.classList.add("hidden");
  $("noWalletPanel")?.classList.remove("hidden");
  $("profileSummary")?.classList.add("hidden");
  $("profileEditForm")?.classList.remove("hidden");

  showLogin();
}

/* =========================================
   ПРОФІЛЬ
   ========================================= */

function showProfileSummary() {
  const name = currentProfile?.display_name || "";
  const email = currentUser?.email || "";

  if ($("profileNameDisplay")) {
    $("profileNameDisplay").textContent = name || "—";
  }

  if ($("profileEmailDisplay")) {
    $("profileEmailDisplay").textContent = email || "—";
  }

  if ($("profileName")) $("profileName").value = name;
  if ($("profileEmail")) $("profileEmail").value = email;

  $("profileEditForm")?.classList.add("hidden");
  $("profileSummary")?.classList.remove("hidden");
}

function showProfileEditor() {
  $("profileSummary")?.classList.add("hidden");
  $("profileEditForm")?.classList.remove("hidden");

  if ($("profileName")) {
    $("profileName").value = currentProfile?.display_name || "";
  }

  if ($("profileEmail")) {
    $("profileEmail").value = currentUser?.email || "";
  }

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
      .select("id, display_name, created_at")
      .single();

    if (insertError) throw insertError;
    currentProfile = inserted;
  }

  if ($("welcomeName")) {
    $("welcomeName").textContent =
      currentProfile.display_name || "Мій кабінет";
  }

  showProfileSummary();
}

async function saveProfile() {
  if (!currentUser) {
    showMessage("Спочатку увійди в акаунт.", true);
    return;
  }

  const name = $("profileName")?.value.trim();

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
      .select("id, display_name, created_at")
      .single();

    if (error) throw error;

    const { error: authError } = await client.auth.updateUser({
      data: { display_name: name }
    });

    if (authError) throw authError;

    currentProfile = data;

    if ($("welcomeName")) $("welcomeName").textContent = name;

    showProfileSummary();

    if (currentWallet) {
      await Promise.all([
        loadWalletMembers(),
        loadTransactions(),
        loadSharedExpenses()
      ]);
    }

    showMessage("Профіль успішно збережено.");

  } catch (error) {
    showMessage(
      "Помилка збереження профілю: " + getErrorMessage(error),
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

  $("walletPanel")?.classList.add("hidden");
  $("noWalletPanel")?.classList.remove("hidden");

  currentWallet = null;

  const { data: memberships, error } = await client
    .from("wallet_members")
    .select("wallet_id, joined_at")
    .eq("user_id", currentUser.id)
    .is("left_at", null)
    .order("joined_at", { ascending: true });

  if (error) throw error;

  if (!memberships || memberships.length === 0) {
    window.sharedWalletBalanceUAH = 0;
    window.sharedWalletBalanceUSD = 0;
    renderTotalUsdCapital();
    return;
  }

  const walletIds = memberships.map((item) => item.wallet_id);

  const { data: wallets, error: walletError } = await client
    .from("shared_wallets")
    .select("id, name, created_at, created_by")
    .in("id", walletIds);

  if (walletError) throw walletError;
  if (!wallets || wallets.length === 0) return;

  currentWallet = wallets[0];

  if ($("walletName")) {
    $("walletName").textContent = currentWallet.name;
  }

  $("noWalletPanel")?.classList.add("hidden");
  $("walletPanel")?.classList.remove("hidden");

  await Promise.all([
    loadWalletBalances(),
    loadWalletMembers(),
    loadTransactions(),
    loadSharedExpenses()
  ]);
}

/* =========================================
   БАЛАНСИ UAH / USD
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

    if (!Number.isFinite(amount)) return;

    if (item.currency === "UAH") uah += amount * sign;
    if (item.currency === "USD") usd += amount * sign;
  });

  window.sharedWalletBalanceUAH = uah;
  window.sharedWalletBalanceUSD = usd;

  if ($("balanceUAH")) {
    $("balanceUAH").textContent = formatMoney(uah, "UAH");
  }

  if ($("balanceUSD")) {
    $("balanceUSD").textContent = formatMoney(usd, "USD");
  }

  await loadNbuUsdRate();
  renderTotalUsdCapital();
}

/* =========================================
   УЧАСНИКИ
   ========================================= */

async function loadWalletMembers() {
  if (!currentWallet) return;

  const box = $("membersList");
  if (!box) return;

  box.textContent = "Завантаження...";

  const { data: members, error } = await client
    .from("wallet_members")
    .select("user_id, joined_at")
    .eq("wallet_id", currentWallet.id)
    .is("left_at", null)
    .order("joined_at", { ascending: true });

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

  const profileMap = createProfileMap(profiles || []);

  if (currentUser && currentProfile?.display_name) {
    profileMap.set(currentUser.id, currentProfile.display_name);
  }

  box.replaceChildren();

  members.forEach((member) => {
    const item = document.createElement("div");
    item.className = "member-item";

    const name = document.createElement("strong");
    const isCurrentUser = member.user_id === currentUser?.id;

    name.textContent =
      getWalletMemberName(member.user_id, profileMap) +
      (isCurrentUser ? " (я)" : "");

    const small = document.createElement("small");
    const joinedDate = member.joined_at
      ? new Date(member.joined_at).toLocaleDateString("uk-UA")
      : "—";

    small.textContent = " · з " + joinedDate;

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
  if (!box) return;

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

  const profileMap = createProfileMap(profiles);

  if (currentUser && currentProfile?.display_name) {
    profileMap.set(currentUser.id, currentProfile.display_name);
  }

  data.forEach((transaction) => {
    const row = document.createElement("div");
    row.className = "transaction-item";

    const left = document.createElement("div");
    const title = document.createElement("strong");

    title.textContent =
      transaction.type === "deposit" ? "Поповнення" : "Зняття";

    const small = document.createElement("small");

    const author = getWalletMemberName(
      transaction.actor_id,
      profileMap
    );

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
   СПІЛЬНІ ВИТРАТИ — ДОПОМІЖНІ
   ========================================= */

function expenseLocalDate() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);

  return local.toISOString().slice(0, 10);
}

async function getExpenseMembers() {
  if (!currentWallet) {
    return { members: [], profileMap: new Map() };
  }

  const { data: members, error } = await client
    .from("wallet_members")
    .select("user_id, joined_at")
    .eq("wallet_id", currentWallet.id)
    .is("left_at", null)
    .order("joined_at", { ascending: true });

  if (error) throw error;

  const memberIds = (members || []).map((member) => member.user_id);
  let profiles = [];

  if (memberIds.length) {
    const result = await client
      .from("profiles")
      .select("id, display_name")
      .in("id", memberIds);

    if (result.error) throw result.error;
    profiles = result.data || [];
  }

  const profileMap = createProfileMap(profiles);

  if (currentUser && currentProfile?.display_name) {
    profileMap.set(currentUser.id, currentProfile.display_name);
  }

  const payerSelect = $("sharedExpensePayer");

  if (payerSelect) {
    const previous = payerSelect.value;
    payerSelect.replaceChildren();

    (members || []).forEach((member) => {
      const option = document.createElement("option");
      option.value = member.user_id;

      const name = getWalletMemberName(member.user_id, profileMap);

      option.textContent = member.user_id === currentUser?.id
        ? name + " (я)"
        : name;

      payerSelect.append(option);
    });

    if (memberIds.includes(previous)) {
      payerSelect.value = previous;
    } else if (currentUser && memberIds.includes(currentUser.id)) {
      payerSelect.value = currentUser.id;
    }
  }

  return { members: members || [], profileMap };
}

function expenseName(userId, profileMap) {
  const name = getWalletMemberName(userId, profileMap);

  return userId === currentUser?.id
    ? name + " (я)"
    : name;
}

function addExpenseText(parent, tag, className, textValue) {
  const node = document.createElement(tag);

  if (className) node.className = className;

  node.textContent = textValue;
  parent.append(node);

  return node;
}

/* =========================================
   РОЗРАХУНОК СПІЛЬНИХ ВИТРАТ
   ========================================= */

function renderExpenseSettlement(expenses, members, profileMap) {
  const box = $("expenseSettlement");
  if (!box) return;

  box.replaceChildren();

  if (!members.length) {
    box.textContent = "Немає активних учасників гаманця.";
    return;
  }

  ["UAH", "USD"].forEach((currency) => {
    const rows = expenses.filter((item) => item.currency === currency);

    const total = rows.reduce(
      (sum, item) => sum + Number(item.amount),
      0
    );

    const share = total / members.length;

    const section = document.createElement("section");
    section.className = "settlement-currency";

    addExpenseText(
      section,
      "strong",
      "",
      currency === "UAH" ? "Гривня (UAH)" : "Долар (USD)"
    );

    addExpenseText(
      section,
      "p",
      "",
      "Загалом: " + formatMoney(total, currency)
    );

    addExpenseText(
      section,
      "p",
      "",
      "Частка кожного: " + formatMoney(share, currency)
    );

    members.forEach((member) => {
      const paid = rows
        .filter((item) => item.paid_by === member.user_id)
        .reduce((sum, item) => sum + Number(item.amount), 0);

      const difference = paid - share;

      addExpenseText(
        section,
        "p",
        "",
        expenseName(member.user_id, profileMap) +
          " — оплатив(ла): " + formatMoney(paid, currency) +
          "; баланс внеску: " +
          (difference >= 0 ? "+" : "−") +
          formatMoney(Math.abs(difference), currency)
      );
    });

    if (members.length === 2) {
      const first = members[0];

      const firstPaid = rows
        .filter((item) => item.paid_by === first.user_id)
        .reduce((sum, item) => sum + Number(item.amount), 0);

      const difference = firstPaid - share;

      if (Math.abs(difference) >= 0.01) {
        const debtor = difference > 0 ? members[1] : members[0];
        const creditor = difference > 0 ? members[0] : members[1];

        addExpenseText(
          section,
          "p",
          "settlement-final",
          expenseName(debtor.user_id, profileMap) +
            " компенсує " +
            expenseName(creditor.user_id, profileMap) +
            ": " +
            formatMoney(Math.abs(difference), currency)
        );
      } else {
        addExpenseText(
          section,
          "p",
          "settlement-even",
          "Витрати розподілені порівну."
        );
      }
    }

    box.append(section);
  });
}

/* =========================================
   ІСТОРІЯ ВИТРАТ — ФІЛЬТРИ
   ========================================= */

function getExpensePeriodDate() {
  const now = new Date();

  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return {
    day: `${year}-${month}-${day}`,
    month: `${year}-${month}`,
    year: String(year)
  };
}

function initializeExpenseHistoryFilters(expenses = []) {
  const defaults = getExpensePeriodDate();

  const dayInput = $("expenseHistoryDay");
  const monthInput = $("expenseHistoryMonth");
  const yearSelect = $("expenseHistoryYear");

  if (dayInput && !dayInput.value) {
    dayInput.value = defaults.day;
  }

  if (monthInput && !monthInput.value) {
    monthInput.value = defaults.month;
  }

  if (yearSelect) {
    const selectedYear = yearSelect.value || defaults.year;
    const years = new Set([defaults.year, selectedYear]);

    expenses.forEach((expense) => {
      const year = String(expense.expense_date || "").slice(0, 4);

      if (/^\d{4}$/.test(year)) {
        years.add(year);
      }
    });

    yearSelect.replaceChildren();

    [...years]
      .sort((a, b) => Number(b) - Number(a))
      .forEach((year) => {
        const option = document.createElement("option");
        option.value = year;
        option.textContent = year;
        yearSelect.append(option);
      });

    yearSelect.value = years.has(selectedYear)
      ? selectedYear
      : defaults.year;
  }
}

function getFilteredSharedExpenses() {
  const day = $("expenseHistoryDay")?.value;
  const month = $("expenseHistoryMonth")?.value;
  const year = $("expenseHistoryYear")?.value;

  return sharedExpenseHistory.filter((expense) => {
    const date = String(expense.expense_date || "").slice(0, 10);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return false;
    }

    if (expenseHistoryPeriod === "day") {
      return date === day;
    }

    if (expenseHistoryPeriod === "month") {
      return date.slice(0, 7) === month;
    }

    if (expenseHistoryPeriod === "year") {
      return date.slice(0, 4) === year;
    }

    return false;
  });
}

/* =========================================
   ПІДРАХУНОК СУМ І КІЛЬКОСТІ
   ========================================= */

function getExpenseCurrencyTotals(expenses) {
  return expenses.reduce(
    (totals, expense) => {
      const amount = Number(expense.amount);

      if (!Number.isFinite(amount)) {
        return totals;
      }

      if (expense.currency === "UAH") {
        totals.UAH += amount;
      }

      if (expense.currency === "USD") {
        totals.USD += amount;
      }

      return totals;
    },
    { UAH: 0, USD: 0 }
  );
}

function getExpenseCountLabel(count) {
  const lastTwo = count % 100;
  const lastOne = count % 10;

  if (lastTwo >= 11 && lastTwo <= 14) {
    return "операцій";
  }

  if (lastOne === 1) {
    return "операція";
  }

  if (lastOne >= 2 && lastOne <= 4) {
    return "операції";
  }

  return "операцій";
}

function formatExpenseDate(date) {
  if (!date) return "Дата невідома";

  const parts = String(date).split("-");

  if (parts.length !== 3) {
    return "Дата невідома";
  }

  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

function formatExpenseMonth(monthKey) {
  const [year, month] = monthKey.split("-").map(Number);
  const date = new Date(year, month - 1, 1);

  const name = date.toLocaleDateString("uk-UA", {
    month: "long"
  });

  return name.charAt(0).toLocaleUpperCase("uk-UA") +
    name.slice(1) +
    " " +
    year;
}

/* =========================================
   ЗАГАЛЬНИЙ ПІДСУМОК ПЕРІОДУ
   ========================================= */

function renderExpenseHistorySummary(expenses) {
  const totals = getExpenseCurrencyTotals(expenses);

  const totalElement = $("expenseHistoryTotal");
  const countElement = $("expenseHistoryCount");

  if (totalElement) {
    totalElement.textContent =
      `${formatMoney(totals.UAH, "UAH")} · ` +
      `${formatMoney(totals.USD, "USD")}`;
  }

  if (countElement) {
    countElement.textContent =
      `${expenses.length} ${getExpenseCountLabel(expenses.length)}`;
  }
}

/* =========================================
   СТВОРЕННЯ ЗГОРТАНОЇ ГРУПИ
   ========================================= */

function createExpenseHistoryGroup({
  title,
  expenses,
  className = "",
  open = false
}) {
  const details = document.createElement("details");
  details.className = "expense-history-group";

  if (className) {
    details.classList.add(className);
  }

  details.open = open;

  const totals = getExpenseCurrencyTotals(expenses);

  const summary = document.createElement("summary");
  summary.className = "expense-history-group-summary";

  const heading = document.createElement("div");
  heading.className = "expense-history-group-heading";

  addExpenseText(
    heading,
    "strong",
    "expense-history-group-title",
    title
  );

  addExpenseText(
    heading,
    "small",
    "expense-history-group-count",
    `${expenses.length} ${getExpenseCountLabel(expenses.length)}`
  );

  const amounts = document.createElement("div");
  amounts.className = "expense-history-group-amounts";

  addExpenseText(
    amounts,
    "span",
    "expense-history-amount-uah",
    formatMoney(totals.UAH, "UAH")
  );

  addExpenseText(
    amounts,
    "span",
    "expense-history-amount-usd",
    formatMoney(totals.USD, "USD")
  );

  summary.append(heading, amounts);

  const content = document.createElement("div");
  content.className = "expense-history-group-content";

  details.append(summary, content);

  return {
    details,
    content,
    totals
  };
}

/* =========================================
   ОДИН ЗАПИС ВИТРАТИ
   ========================================= */

function createSharedExpenseRow(expense) {
  const row = document.createElement("article");
  row.className = "shared-expense-item";

  const main = document.createElement("div");
  main.className = "shared-expense-main";

  addExpenseText(
    main,
    "span",
    "shared-expense-date",
    formatExpenseDate(expense.expense_date)
  );

  addExpenseText(
    main,
    "strong",
    "shared-expense-title",
    expense.title || "Без назви"
  );

  const amount = document.createElement("strong");
  amount.className = "shared-expense-amount";
  amount.textContent = formatMoney(expense.amount, expense.currency);

  main.append(amount);
  row.append(main);

  const meta = document.createElement("div");
  meta.className = "shared-expense-meta";
  addExpenseText(
    meta,
    "small",
    "",
    (expense.category || "Без категорії") +
      " · оплатив(ла): " +
      expenseName(expense.paid_by, expenseHistoryProfileMap)
  );

  if (expense.note) {
    addExpenseText(meta, "small", "expense-note", expense.note);
  }

  row.append(meta);
  return row;
}

/* =========================================
   ВИТРАТИ ВСЕРЕДИНІ ДНЯ
   ========================================= */

function renderExpenseDayContent(container, expenses) {
  const records = document.createElement("div");
  records.className = "expense-history-records";

  expenses.forEach((expense) => {
    records.append(createSharedExpenseRow(expense));
  });

  container.append(records);

  const totals = getExpenseCurrencyTotals(expenses);

  const footer = document.createElement("div");
  footer.className = "expense-history-day-footer";

  addExpenseText(
    footer,
    "strong",
    "",
    "Разом за день"
  );

  const amounts = document.createElement("div");
  amounts.className = "expense-history-day-totals";

  addExpenseText(
    amounts,
    "strong",
    "expense-history-amount-uah",
    formatMoney(totals.UAH, "UAH")
  );

  addExpenseText(
    amounts,
    "strong",
    "expense-history-amount-usd",
    formatMoney(totals.USD, "USD")
  );

  footer.append(amounts);
  container.append(footer);
}

/* =========================================
   ГРУПУВАННЯ ЗА ДНЯМИ
   ========================================= */

function groupExpensesByDay(expenses) {
  const groups = new Map();

  expenses.forEach((expense) => {
    const date = String(expense.expense_date || "").slice(0, 10);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return;
    }

    if (!groups.has(date)) {
      groups.set(date, []);
    }

    groups.get(date).push(expense);
  });

  return [...groups.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]));
}

function renderExpenseDayGroup(date, expenses, open = false) {
  const group = createExpenseHistoryGroup({
    title: formatExpenseDate(date),
    expenses,
    className: "expense-history-day-group",
    open
  });

  renderExpenseDayContent(group.content, expenses);

  return group.details;
}

/* =========================================
   РЕЖИМ: ДЕНЬ
   ========================================= */

function renderExpenseHistoryDay(expenses, list) {
  const date = $("expenseHistoryDay")?.value;

  if (!date || !expenses.length) {
    return;
  }

  const group = createExpenseHistoryGroup({
    title: formatExpenseDate(date),
    expenses,
    className: "expense-history-selected-day",
    open: true
  });

  renderExpenseDayContent(group.content, expenses);

  list.append(group.details);
}

/* =========================================
   РЕЖИМ: МІСЯЦЬ
   Кожен день окремо
   ========================================= */

function renderExpenseHistoryMonth(expenses, list) {
  const days = groupExpensesByDay(expenses);

  days.forEach(([date, dayExpenses]) => {
    list.append(
      renderExpenseDayGroup(date, dayExpenses, false)
    );
  });
}

/* =========================================
   РЕЖИМ: РІК
   Місяць → день → витрати
   ========================================= */

function renderExpenseHistoryYear(expenses, list) {
  const months = new Map();

  expenses.forEach((expense) => {
    const date = String(expense.expense_date || "").slice(0, 10);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return;
    }

    const monthKey = date.slice(0, 7);

    if (!months.has(monthKey)) {
      months.set(monthKey, []);
    }

    months.get(monthKey).push(expense);
  });

  const sortedMonths = [...months.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]));

  sortedMonths.forEach(([monthKey, monthExpenses]) => {
    const monthGroup = createExpenseHistoryGroup({
      title: formatExpenseMonth(monthKey),
      expenses: monthExpenses,
      className: "expense-history-month-group",
      open: false
    });

    const days = groupExpensesByDay(monthExpenses);

    days.forEach(([date, dayExpenses]) => {
      monthGroup.content.append(
        renderExpenseDayGroup(date, dayExpenses, false)
      );
    });

    const monthFooter = document.createElement("div");
    monthFooter.className = "expense-history-month-footer";

    const totals = getExpenseCurrencyTotals(monthExpenses);

    addExpenseText(
      monthFooter,
      "strong",
      "",
      "Разом за місяць"
    );

    addExpenseText(
      monthFooter,
      "span",
      "expense-history-amount-uah",
      formatMoney(totals.UAH, "UAH")
    );

    addExpenseText(
      monthFooter,
      "span",
      "expense-history-amount-usd",
      formatMoney(totals.USD, "USD")
    );

    monthGroup.content.append(monthFooter);
    list.append(monthGroup.details);
  });
}

/* =========================================
   ГОЛОВНИЙ РЕНДЕР ІСТОРІЇ
   ========================================= */

function renderFilteredSharedExpenses() {
  const list = $("sharedExpensesList");
  if (!list) return;

  const expenses = getFilteredSharedExpenses();

  renderExpenseHistorySummary(expenses);
  list.replaceChildren();

  if (!expenses.length) {
    addExpenseText(
      list,
      "div",
      "empty-state",
      "За вибраний період витрат немає."
    );

    return;
  }

  if (expenseHistoryPeriod === "day") {
    renderExpenseHistoryDay(expenses, list);
    return;
  }

  if (expenseHistoryPeriod === "month") {
    renderExpenseHistoryMonth(expenses, list);
    return;
  }

  if (expenseHistoryPeriod === "year") {
    renderExpenseHistoryYear(expenses, list);
  }
}

/* =========================================
   ПЕРЕМИКАННЯ ПЕРІОДІВ
   ========================================= */

function setExpenseHistoryPeriod(period) {
  if (!["day", "month", "year"].includes(period)) {
    return;
  }

  expenseHistoryPeriod = period;

  document.querySelectorAll("[data-expense-period]").forEach((button) => {
    const active = button.dataset.expensePeriod === period;

    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });

  document.querySelectorAll("[data-period-field]").forEach((field) => {
    field.hidden = field.dataset.periodField !== period;
  });

  renderFilteredSharedExpenses();
}

/* =========================================
   ІНІЦІАЛІЗАЦІЯ ФІЛЬТРІВ
   ========================================= */

function setupExpenseHistoryFilters() {
  document.querySelectorAll("[data-expense-period]").forEach((button) => {
    button.addEventListener("click", () => {
      setExpenseHistoryPeriod(button.dataset.expensePeriod);
    });
  });

  [
    "expenseHistoryDay",
    "expenseHistoryMonth",
    "expenseHistoryYear"
  ].forEach((id) => {
    $(id)?.addEventListener("change", renderFilteredSharedExpenses);
  });

  initializeExpenseHistoryFilters();
  setExpenseHistoryPeriod("day");
}

/* =========================================
   ЗАВАНТАЖЕННЯ СПІЛЬНИХ ВИТРАТ
   ========================================= */

async function loadSharedExpenses() {
  if (!currentWallet) return;

  const list = $("sharedExpensesList");
  if (!list) return;

  list.textContent = "Завантаження витрат...";

  let allExpenses = [];
  const pageSize = 1000;
  let offset = 0;

  while (true) {
    const { data, error } = await client
      .from("shared_expenses")
      .select(
        "id, created_by, paid_by, title, category, amount, currency, expense_date, note, created_at"
      )
      .eq("wallet_id", currentWallet.id)
      .order("expense_date", { ascending: false })
      .order("created_at", { ascending: false })
      .range(offset, offset + pageSize - 1);

    if (error) throw error;

    const page = data || [];
    allExpenses = allExpenses.concat(page);

    if (page.length < pageSize) break;

    offset += pageSize;
  }

  sharedExpenseHistory = allExpenses;

  const { members, profileMap } = await getExpenseMembers();

  expenseHistoryProfileMap = profileMap;

  const totals = getExpenseCurrencyTotals(allExpenses);

  if ($("expensesTotalUAH")) {
    $("expensesTotalUAH").textContent = formatMoney(
      totals.UAH,
      "UAH"
    );
  }

  if ($("expensesTotalUSD")) {
    $("expensesTotalUSD").textContent = formatMoney(
      totals.USD,
      "USD"
    );
  }

  renderExpenseSettlement(allExpenses, members, profileMap);

  initializeExpenseHistoryFilters(allExpenses);
  renderFilteredSharedExpenses();
}

/* =========================================
   ЗБЕРЕЖЕННЯ СПІЛЬНОЇ ВИТРАТИ
   ========================================= */

async function saveSharedExpense(event) {
  event.preventDefault();

  if (!currentWallet || !currentUser) {
    showMessage("Спільний гаманець не відкрито.", true);
    return;
  }

  const title = $("sharedExpenseTitle").value.trim();
  const amount = Number($("sharedExpenseAmount").value);
  const currency = $("sharedExpenseCurrency").value;
  const paidBy = $("sharedExpensePayer").value;
  const expenseDate = $("sharedExpenseDate").value;

  if (
    !title ||
    !paidBy ||
    !expenseDate ||
    !Number.isFinite(amount) ||
    amount <= 0
  ) {
    showMessage("Перевір назву, платника, дату та суму витрати.", true);
    return;
  }

  const button = $("sharedExpenseForm").querySelector(
    'button[type="submit"]'
  );

  setBusy(button, true, "ЗБЕРЕЖЕННЯ...");

  try {
    const { error } = await client
      .from("shared_expenses")
      .insert({
        wallet_id: currentWallet.id,
        created_by: currentUser.id,
        paid_by: paidBy,
        title,
        category: $("sharedExpenseCategory").value,
        amount,
        currency,
        expense_date: expenseDate,
        note: $("sharedExpenseNote").value.trim() || null
      });

    if (error) throw error;

    $("sharedExpenseForm").reset();
    $("sharedExpenseDate").value = expenseLocalDate();

    await loadSharedExpenses();

    showMessage("Спільну витрату збережено.");

  } catch (error) {
    showMessage(
      "Не вдалося зберегти витрату: " + getErrorMessage(error),
      true
    );
  } finally {
    setBusy(button, false);
  }
}

/* =========================================
   СТВОРЕННЯ ГАМАНЦЯ
   ========================================= */

async function createWallet() {
  const name = $("newWalletName")?.value.trim();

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
    showMessage(
      "Помилка створення: " + getErrorMessage(error),
      true
    );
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

    if ($("inviteToken")) $("inviteToken").textContent = token;
    if ($("inviteLink")) $("inviteLink").value = url.toString();

    $("inviteResult")?.classList.remove("hidden");

    const qr = $("qrCode");

    if (qr) {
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
    }

    showMessage("Запрошення створено. Термін дії — 24 години.");

  } catch (error) {
    showMessage(
      "Помилка запрошення: " + getErrorMessage(error),
      true
    );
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
    showMessage(
      "Помилка приєднання: " + getErrorMessage(error),
      true
    );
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
    showMessage(
      "Помилка операції: " + getErrorMessage(error),
      true
    );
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
    const { error } = await client.auth.updateUser({ password });

    if (error) throw error;

    $("newPassword").value = "";
    $("confirmPassword").value = "";

    showMessage("Пароль успішно змінено.");

  } catch (error) {
    showMessage(
      "Помилка зміни пароля: " + getErrorMessage(error),
      true
    );
  } finally {
    setBusy(button, false);
  }
}

/* =========================================
   КОПІЮВАННЯ ЗАПРОШЕННЯ
   ========================================= */

async function copyInvite() {
  const link = $("inviteLink")?.value;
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
   ІНІЦІАЛІЗАЦІЯ КОРИСТУВАЧА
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
      "Помилка завантаження кабінету: " + getErrorMessage(error),
      true
    );
  }
}

/* =========================================
   ПОДІЇ ІНТЕРФЕЙСУ
   ========================================= */

function setupInterface() {
  document.querySelectorAll("[data-wallet-tab]").forEach((button) => {
    button.addEventListener("click", () => {
      activateWalletTab(button.dataset.walletTab);
    });
  });

  activateWalletTab("members");

  setupExpenseHistoryFilters();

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
      showMessage(
        "Помилка входу: " + getErrorMessage(error),
        true
      );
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
          data: { display_name: name }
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
      showMessage(
        "Помилка реєстрації: " + getErrorMessage(error),
        true
      );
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

  $("saveTransactionButton")?.addEventListener(
    "click",
    saveTransaction
  );

  $("sharedExpenseForm")?.addEventListener(
    "submit",
    saveSharedExpense
  );

  if ($("sharedExpenseDate")) {
    $("sharedExpenseDate").value = expenseLocalDate();
  }

  $("changePasswordButton")?.addEventListener(
    "click",
    changePassword
  );

  $("refreshWalletButton")?.addEventListener("click", async () => {
    if (!client || !currentUser) return;

    const button = $("refreshWalletButton");
    setBusy(button, true);

    try {
      await loadWallet();
      showMessage("Дані оновлено.");
    } catch (error) {
      showMessage(
        "Помилка оновлення: " + getErrorMessage(error),
        true
      );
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
      showMessage(
        "Помилка виходу: " + getErrorMessage(error),
        true
      );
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

    showMessage(
      "Supabase не підключений. Перевір supabase.js.",
      true
    );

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

    showMessage(
      "Помилка авторизації: " + getErrorMessage(error),
      true
    );
  }
}

/* =========================================
   ПОВЕРНЕННЯ НА ГОЛОВНУ
   ========================================= */

function setupBackHomeButton() {
  $("backHomeButton")?.addEventListener("click", () => {
    window.location.replace(
      new URL("./index.html", window.location.href).href
    );
  });
}

/* =========================================
   ЗАПУСК
   ========================================= */

function startApp() {
  setupInterface();
  setupBackHomeButton();

  if (!client) {
    showAuth();

    showMessage(
      "Не знайдено підключення Supabase. Перевір supabase.js.",
      true
    );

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
  document.addEventListener("DOMContentLoaded", startApp, {
    once: true
  });
} else {
  startApp();
}

/* =========================================
   OFFLINE SAVINGS — AUTO RESET ZOOM
   ========================================= */

(() => {
  "use strict";

  function resetZoom() {
    const viewport = document.querySelector('meta[name="viewport"]');

    if (viewport) {
      viewport.setAttribute(
        "content",
        "width=device-width, initial-scale=1, maximum-scale=1, minimum-scale=1, user-scalable=no, viewport-fit=cover"
      );
    }
  }

  document.addEventListener("touchend", resetZoom, {
    passive: true
  });

  document.addEventListener("gestureend", resetZoom, {
    passive: true
  });

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) resetZoom();
  });
})();
