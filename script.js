(() => {
  "use strict";

  const STORAGE_KEY = "offline_savings_v2";
  const LEGACY_KEY = "offline_savings_v1";
  const NBU_URL = "https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?valcode=USD&json";
  const defaults = { balances: { usd: 0, uah: 0 }, goals: { usd: 0, uah: 0 }, rate: 41.50, rateSource: "manual", rateDate: null, history: [] };
  let state = loadState();
  let activeCurrency = "usd";
  const $ = id => document.getElementById(id);

  const money = (value, currency) => {
    const symbol = currency === "usd" ? "$" : "₴";
    return symbol + Number(value || 0).toLocaleString("uk-UA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_KEY);
      const saved = raw ? JSON.parse(raw) : null;
      if (!saved || typeof saved !== "object") return structuredClone(defaults);
      return {
        balances: { ...defaults.balances, ...(saved.balances || {}) },
        goals: { ...defaults.goals, ...(saved.goals || {}) },
        rate: Number(saved.rate) > 0 ? Number(saved.rate) : defaults.rate,
        rateSource: saved.rateSource || "manual",
        rateDate: saved.rateDate || null,
        history: Array.isArray(saved.history) ? saved.history : []
      };
    } catch { return structuredClone(defaults); }
  }

  function saveState() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }

  function render() {
    const usd = Number(state.balances.usd) || 0;
    const uah = Number(state.balances.uah) || 0;
    const rate = Number(state.rate) || defaults.rate;
    const totalUsd = usd + uah / rate;
    $("usdBalance").textContent = money(usd, "usd");
    $("uahBalance").textContent = money(uah, "uah");
    $("combinedTotal").textContent = money(totalUsd, "usd");
    $("uahEquivalent").textContent = money(totalUsd * rate, "uah") + " за курсом НБУ";
    $("exchangeRate").value = rate.toFixed(4);
    $("rateSource").textContent = state.rateSource === "nbu" ? "НБУ · офіційний" : "Ручний курс";
    $("rateStatus").textContent = navigator.onLine ? "Інтернет доступний" : "Офлайн · збережений курс";
    $("rateUpdated").textContent = state.rateDate
      ? "Дата курсу: " + state.rateDate + " · перевірено " + new Date(state.rateFetchedAt || Date.now()).toLocaleString("uk-UA")
      : "Курс ще не отримувався з НБУ";
    updateGoal("usd"); updateGoal("uah"); renderHistory();
    if ($("manageDialog").open) updateDialog();
  }

  function updateGoal(currency) {
    const balance = Number(state.balances[currency]) || 0;
    const goal = Number(state.goals[currency]) || 0;
    const percent = goal > 0 ? Math.min(100, balance / goal * 100) : 0;
    $(currency + "GoalLabel").textContent = money(goal, currency);
    $(currency + "Progress").style.width = percent + "%";
    $(currency + "ProgressLabel").textContent = goal > 0 ? Math.floor(balance / goal * 100) + "% накопичено" : "Ціль не встановлена";
  }

  function renderHistory() {
    const list = $("historyList");
    const history = [...state.history].sort((a, b) => b.timestamp - a.timestamp);
    $("historyCount").textContent = history.length + (history.length === 1 ? " запис" : " записів");
    if (!history.length) {
      list.innerHTML = '<div class="empty-state">Операцій поки немає.<br>Додайте перше заощадження.</div>';
      return;
    }
    list.innerHTML = history.slice(0, 40).map(item => {
      const type = item.type === "add" ? "add" : "subtract";
      const sign = type === "add" ? "+" : "−";
      const date = new Date(item.timestamp).toLocaleString("uk-UA", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
      const label = item.currency === "usd" ? "USD" : "UAH";
      const note = escapeHtml(item.note || (type === "add" ? "Поповнення" : "Вилучення"));
      return `<div class="history-item"><div class="history-icon ${type}">${sign}</div><div class="history-info"><div class="history-title">${note}</div><div class="history-meta">${label} · ${date}</div></div><div class="history-amount ${type}">${sign}${money(item.amount, item.currency)}</div></div>`;
    }).join("");
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  }

  function updateDialog() {
    const isUsd = activeCurrency === "usd";
    $("dialogEyebrow").textContent = isUsd ? "СКАРБНИЧКА USD" : "СКАРБНИЧКА UAH";
    $("dialogTitle").textContent = isUsd ? "Керування доларами" : "Керування гривнями";
    $("dialogBalance").textContent = money(state.balances[activeCurrency], activeCurrency);
    $("goalAmount").value = state.goals[activeCurrency] || "";
  }

  async function refreshNbuRate(silent = false) {
    const button = $("refreshRateBtn");
    if (!navigator.onLine) {
      $("rateStatus").textContent = "Офлайн · використовується збережений курс";
      if (!silent) alert("Немає підключення до інтернету. Залишено останній збережений курс.");
      return false;
    }
    button.disabled = true;
    button.textContent = "Оновлення…";
    $("rateStatus").textContent = "Запит до НБУ…";
    try {
      const response = await fetch(NBU_URL, { cache: "no-store" });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const data = await response.json();
      if (!Array.isArray(data) || !data[0] || !Number(data[0].rate)) throw new Error("НБУ повернув некоректні дані");
      const item = data[0];
      state.rate = Number(Number(item.rate).toFixed(4));
      state.rateSource = "nbu";
      state.rateDate = item.exchangedate || new Date().toISOString().slice(0, 10);
      state.rateFetchedAt = Date.now();
      saveState();
      render();
      $("rateStatus").textContent = "Курс НБУ оновлено";
      return true;
    } catch (error) {
      $("rateStatus").textContent = "Не вдалося оновити · старий курс";
      if (!silent) alert("Не вдалося отримати курс НБУ. Перевірте інтернет. Попередній курс збережено.\n\n" + error.message);
      return false;
    } finally {
      button.disabled = false;
      button.textContent = "Оновити курс НБУ";
    }
  }

  document.querySelectorAll("[data-open]").forEach(button => button.addEventListener("click", () => {
    activeCurrency = button.dataset.open;
    updateDialog();
    $("manageDialog").showModal();
  }));

  $("operationForm").addEventListener("submit", event => {
    event.preventDefault();
    const amount = Number($("operationAmount").value);
    const type = $("operationType").value;
    if (!Number.isFinite(amount) || amount <= 0) return alert("Введіть коректну суму більше нуля.");
    if (type === "subtract" && amount > Number(state.balances[activeCurrency])) return alert("Недостатньо коштів у цій скарбничці.");
    state.balances[activeCurrency] = Number((Number(state.balances[activeCurrency]) + (type === "add" ? amount : -amount)).toFixed(2));
    state.history.push({
      id: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random())),
      currency: activeCurrency, type, amount: Number(amount.toFixed(2)),
      note: $("operationNote").value.trim(), timestamp: Date.now()
    });
    saveState(); render(); $("operationForm").reset(); $("manageDialog").close();
  });

  $("saveGoalBtn").addEventListener("click", () => {
    const value = Number($("goalAmount").value);
    if (!Number.isFinite(value) || value < 0) return alert("Введіть коректну ціль.");
    state.goals[activeCurrency] = Number(value.toFixed(2));
    saveState(); render(); updateDialog();
  });

  $("exchangeRate").addEventListener("change", () => {
    const rate = Number($("exchangeRate").value);
    if (!Number.isFinite(rate) || rate <= 0) { alert("Курс має бути більшим за нуль."); render(); return; }
    state.rate = Number(rate.toFixed(4));
    state.rateSource = "manual";
    state.rateDate = null;
    saveState(); render();
  });

  $("refreshRateBtn").addEventListener("click", () => refreshNbuRate(false));

  $("exportBtn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ app: "OFFLINE-SAVINGS", version: 2, exportedAt: new Date().toISOString(), data: state }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = "offline-savings-backup-" + new Date().toISOString().slice(0, 10) + ".json";
    document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
  });

  $("importBtn").addEventListener("click", () => $("importFile").click());
  $("importFile").addEventListener("change", async event => {
    const file = event.target.files[0]; if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const incoming = parsed.data || parsed;
      if (!incoming.balances || !incoming.goals || !Array.isArray(incoming.history)) throw new Error("Невірний формат резервної копії.");
      if (!confirm("Імпорт замінить поточні дані. Продовжити?")) return;
      state = {
        balances: { usd: Math.max(0, Number(incoming.balances.usd) || 0), uah: Math.max(0, Number(incoming.balances.uah) || 0) },
        goals: { usd: Math.max(0, Number(incoming.goals.usd) || 0), uah: Math.max(0, Number(incoming.goals.uah) || 0) },
        rate: Number(incoming.rate) > 0 ? Number(incoming.rate) : defaults.rate,
        rateSource: incoming.rateSource || "manual", rateDate: incoming.rateDate || null,
        rateFetchedAt: incoming.rateFetchedAt || null, history: incoming.history
      };
      saveState(); render(); alert("Резервну копію імпортовано.");
    } catch (error) { alert("Не вдалося імпортувати файл: " + error.message); }
    finally { event.target.value = ""; }
  });

  window.addEventListener("online", () => refreshNbuRate(true));
  render();
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").then(() => {
        if (navigator.onLine) refreshNbuRate(true);
      }).catch(error => console.warn("Service worker registration failed:", error));
    });
  } else if (navigator.onLine) {
    refreshNbuRate(true);
  }
})();
