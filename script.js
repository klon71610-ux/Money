
(() => {
  "use strict";

  const STORAGE_KEY = "offline_savings_v3";
  const OLD_KEYS = ["offline_savings_v2", "offline_savings_v1"];

  const NBU_URL =
    "https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?valcode=USD&json";

  const defaults = {
    balances: { usd: 0, uah: 0 },
    goals: { usd: 0, uah: 0 },
    rate: 41.50,
    rateSource: "manual",
    rateDate: null,
    rateFetchedAt: null,
    history: [],
    personalGoals: [],
    goalTransactions: []
  };

  let state = loadState();
  let activeCurrency = "usd";
  let activeGoalId = null;
  let editingGoalId = null;

  const $ = id => document.getElementById(id);

  function makeId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2);
  }

  function money(value, currency) {
    const symbol = currency === "usd" ? "$" : "₴";
    return symbol + Number(value || 0).toLocaleString("uk-UA", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function loadState() {
    try {
      let raw = localStorage.getItem(STORAGE_KEY);

      if (!raw) {
        for (const key of OLD_KEYS) {
          raw = localStorage.getItem(key);
          if (raw) break;
        }
      }

      const saved = raw ? JSON.parse(raw) : null;

      if (!saved || typeof saved !== "object") {
        return JSON.parse(JSON.stringify(defaults));
      }

      return {
        ...defaults,
        balances: {
          ...defaults.balances,
          ...(saved.balances || {})
        },
        goals: {
          ...defaults.goals,
          ...(saved.goals || {})
        },
        rate: Number(saved.rate) > 0 ? Number(saved.rate) : defaults.rate,
        rateSource: saved.rateSource || "manual",
        rateDate: saved.rateDate || null,
        rateFetchedAt: saved.rateFetchedAt || null,
        history: Array.isArray(saved.history) ? saved.history : [],
        personalGoals: Array.isArray(saved.personalGoals)
          ? saved.personalGoals
          : [],
        goalTransactions: Array.isArray(saved.goalTransactions)
          ? saved.goalTransactions
          : []
      };
    } catch (error) {
      console.error("Помилка читання даних:", error);
      return JSON.parse(JSON.stringify(defaults));
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (error) {
      alert("Не вдалося зберегти дані на пристрої.");
      console.error(error);
      return false;
    }
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  // ОСНОВНЕ ВІДОБРАЖЕННЯ

  function render() {
    const usd = Number(state.balances.usd) || 0;
    const uah = Number(state.balances.uah) || 0;
    const rate = Number(state.rate) || defaults.rate;

    const totalUsd = usd + uah / rate;

    $("usdBalance").textContent = money(usd, "usd");
    $("uahBalance").textContent = money(uah, "uah");

    $("combinedTotal").textContent = money(totalUsd, "usd");

    $("uahEquivalent").textContent =
      money(totalUsd * rate, "uah") + " за поточним курсом";

    $("exchangeRate").value = rate.toFixed(4);

    $("rateSource").textContent =
      state.rateSource === "nbu" ? "НБУ · офіційний" : "Ручний курс";

    $("rateStatus").textContent = navigator.onLine
      ? "Інтернет доступний"
      : "Офлайн · збережений курс";

    $("rateUpdated").textContent = state.rateDate
      ? "Дата курсу: " + state.rateDate
      : "Курс ще не отримувався з НБУ";

    updateBalanceGoal("usd");
    updateBalanceGoal("uah");

    renderHistory();
    renderGoals();

    if ($("manageDialog").open) {
      updateManageDialog();
    }

    if ($("goalDetailDialog").open && activeGoalId) {
      renderGoalDetail();
    }
  }

  function updateBalanceGoal(currency) {
    const balance = Number(state.balances[currency]) || 0;
    const goal = Number(state.goals[currency]) || 0;

    const percent = goal > 0
      ? Math.min(100, balance / goal * 100)
      : 0;

    $(currency + "GoalLabel").textContent = money(goal, currency);

    $(currency + "Progress").style.width = percent + "%";

    $(currency + "ProgressLabel").textContent =
      goal > 0
        ? Math.floor(balance / goal * 100) + "% накопичено"
        : "Ціль не встановлена";
  }

  // ЗАГАЛЬНА ІСТОРІЯ

  function renderHistory() {
    const list = $("historyList");

    const items = [...state.history].sort(
      (a, b) => b.timestamp - a.timestamp
    );

    $("historyCount").textContent =
      items.length + " записів";

    if (!items.length) {
      list.innerHTML =
        '<div class="empty-state">Операцій поки немає.<br>Додайте перше заощадження.</div>';
      return;
    }

    list.innerHTML = items.slice(0, 50).map(item => {
      const add = item.type === "add";
      const type = add ? "add" : "subtract";
      const sign = add ? "+" : "−";

      const date = new Date(item.timestamp).toLocaleString("uk-UA", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });

      const currency = item.currency === "usd" ? "usd" : "uah";

      return `
        <div class="history-item">
          <div class="history-icon ${type}">${sign}</div>

          <div class="history-info">
            <div class="history-title">
              ${escapeHtml(item.note || (add ? "Поповнення" : "Вилучення"))}
            </div>
            <div class="history-meta">
              ${currency.toUpperCase()} · ${date}
            </div>
          </div>

          <div class="history-amount ${type}">
            ${sign}${money(item.amount, currency)}
          </div>
        </div>
      `;
    }).join("");
  }

  // ЦІЛІ

  function pluralGoals(count) {
    if (count === 1) return "1 мета";
    if (count >= 2 && count <= 4) return count + " мети";
    return count + " цілей";
  }

  function renderGoals() {
    const goals = state.personalGoals;

    $("goalsCount").textContent = pluralGoals(goals.length);
    $("goalsDialogCount").textContent = pluralGoals(goals.length);

    const list = $("goalsList");

    if (!goals.length) {
      list.innerHTML = `
        <div class="empty-state">
          Поки немає створених цілей.<br>
          Натисніть «Нова мета», щоб почати.
        </div>
      `;
      return;
    }

    list.innerHTML = goals.map(goal => {
      const currency = goal.currency === "usd" ? "usd" : "uah";
      const collected = Number(goal.collected) || 0;
      const target = Number(goal.target) || 0;
      const remaining = Math.max(0, target - collected);

      const percent = target > 0
        ? Math.min(100, collected / target * 100)
        : 0;

      return `
        <button
          class="goal-card"
          type="button"
          data-goal-id="${escapeHtml(goal.id)}"
        >
          <span class="goal-card-top">
            <strong>${escapeHtml(goal.name)}</strong>
            <span class="goal-currency">${currency.toUpperCase()}</span>
          </span>

          <span class="goal-card-amount">
            ${money(collected, currency)}
            <small>зібрано</small>
          </span>

          <span class="goal-card-meta">
            <span>Потрібно ${money(target, currency)}</span>
            <span>Ще ${money(remaining, currency)}</span>
          </span>

          <span class="progress-track">
            <span class="progress-fill" style="width:${percent}%"></span>
          </span>

          <span class="goal-card-percent">
            ${Math.floor(percent)}% виконано · Відкрити мету →
          </span>
        </button>
      `;
    }).join("");

    list.querySelectorAll("[data-goal-id]").forEach(button => {
      button.addEventListener("click", () => {
        activeGoalId = button.dataset.goalId;

        $("goalsDialog").close();

        renderGoalDetail();
        $("goalDetailDialog").showModal();
      });
    });
  }

  function getActiveGoal() {
    return state.personalGoals.find(
      goal => goal.id === activeGoalId
    ) || null;
  }

  function renderGoalDetail() {
    const goal = getActiveGoal();

    if (!goal) {
      $("goalDetailDialog").close();
      return;
    }

    const currency = goal.currency === "usd" ? "usd" : "uah";
    const collected = Number(goal.collected) || 0;
    const target = Number(goal.target) || 0;
    const remaining = Math.max(0, target - collected);

    const percent = target > 0
      ? Math.min(100, collected / target * 100)
      : 0;

    $("goalDetailName").textContent = goal.name;

    $("goalDetailCollected").textContent =
      money(collected, currency);

    $("goalDetailTarget").textContent =
      money(target, currency);

    $("goalDetailRemaining").textContent =
      money(remaining, currency);

    $("goalDetailProgress").style.width = percent + "%";

    $("goalDetailPercent").textContent =
      Math.floor(percent) + "% зібрано";

    const transactions = state.goalTransactions
      .filter(item => item.goalId === goal.id)
      .sort((a, b) => b.timestamp - a.timestamp);

    $("goalTransactionsCount").textContent =
      String(transactions.length);

    if (!transactions.length) {
      $("goalTransactionsList").innerHTML =
        '<div class="empty-state">Операцій за цією метою ще немає.</div>';
      return;
    }

    $("goalTransactionsList").innerHTML = transactions.map(item => {
      const add = item.type === "add";
      const type = add ? "add" : "subtract";
      const sign = add ? "+" : "−";

      const date = new Date(item.timestamp).toLocaleString("uk-UA", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });

      return `
        <div class="history-item">
          <div class="history-icon ${type}">${sign}</div>

          <div class="history-info">
            <div class="history-title">
              ${escapeHtml(item.note || (add ? "Поповнення мети" : "Зняття з мети"))}
            </div>
            <div class="history-meta">${date}</div>
          </div>

          <div class="history-amount ${type}">
            ${sign}${money(item.amount, currency)}
          </div>
        </div>
      `;
    }).join("");
  }

  // СТВОРЕННЯ ТА РЕДАГУВАННЯ МЕТИ

  function openGoalForm(goal = null) {
    editingGoalId = goal ? goal.id : null;

    $("goalFormTitle").textContent = goal
      ? "Редагувати мету"
      : "Створити мету";

    $("newGoalName").value = goal ? goal.name : "";
    $("newGoalTarget").value = goal ? goal.target : "";

    $("newGoalCurrency").value = goal
      ? goal.currency
      : "uah";

    $("newGoalCurrency").disabled = !!goal;

    $("newGoalDialog").showModal();
  }

  $("openGoalsBtn").addEventListener("click", () => {
    renderGoals();
    $("goalsDialog").showModal();
  });

  $("newGoalBtn").addEventListener("click", () => {
    $("goalsDialog").close();
    openGoalForm();
  });

  $("goalCreateForm").addEventListener("submit", event => {
    event.preventDefault();

    const name = $("newGoalName").value.trim();
    const target = Number($("newGoalTarget").value);
    const currency = $("newGoalCurrency").value;

    if (!name || !Number.isFinite(target) || target <= 0) {
      alert("Вкажіть назву та суму мети більше нуля.");
      return;
    }

    if (editingGoalId) {
      const goal = state.personalGoals.find(
        item => item.id === editingGoalId
      );

      if (!goal) return;

      goal.name = name;
      goal.target = Number(target.toFixed(2));
    } else {
      state.personalGoals.push({
        id: makeId(),
        name,
        target: Number(target.toFixed(2)),
        currency,
        collected: 0,
        createdAt: Date.now()
      });
    }

    if (!saveState()) return;

    $("newGoalDialog").close();
    $("goalCreateForm").reset();

    const wasEditing = !!editingGoalId;
    editingGoalId = null;

    render();

    if (wasEditing) {
      renderGoalDetail();
      $("goalDetailDialog").showModal();
    } else {
      $("goalsDialog").showModal();
    }
  });

  // ОПЕРАЦІЇ ВСЕРЕДИНІ МЕТИ

  $("saveGoalOperationBtn").addEventListener("click", () => {
    const goal = getActiveGoal();

    if (!goal) return;

    const amount = Number($("goalOperationAmount").value);
    const type = $("goalOperationType").value;

    const currency = goal.currency === "usd" ? "usd" : "uah";

    if (!Number.isFinite(amount) || amount <= 0) {
      alert("Введіть суму більше нуля.");
      return;
    }

    const oldCollected = Number(goal.collected) || 0;
    const oldBalance = Number(state.balances[currency]) || 0;

    if (type === "subtract" && amount > oldCollected) {
      alert("Не можна зняти більше, ніж накопичено в цій меті.");
      return;
    }

    if (type === "subtract" && amount > oldBalance) {
      alert("На основному балансі недостатньо коштів.");
      return;
    }

    const change = type === "add" ? amount : -amount;

    // Зміна суми конкретної мети
    goal.collected = Number((oldCollected + change).toFixed(2));

    // Та сама зміна основного балансу
    state.balances[currency] =
      Number((oldBalance + change).toFixed(2));

    const timestamp = Date.now();
    const note = $("goalOperationNote").value.trim();

    // Окрема історія мети
    state.goalTransactions.push({
      id: makeId(),
      goalId: goal.id,
      type,
      amount: Number(amount.toFixed(2)),
      note,
      timestamp
    });

    // Загальна історія основного балансу
    state.history.push({
      id: makeId(),
      currency,
      type,
      amount: Number(amount.toFixed(2)),
      note: (note ? note + " · " : "") + "Мета: " + goal.name,
      timestamp
    });

    if (!saveState()) {
      goal.collected = oldCollected;
      state.balances[currency] = oldBalance;
      state.goalTransactions.pop();
      state.history.pop();
      return;
    }

    $("goalOperationAmount").value = "";
    $("goalOperationNote").value = "";

    render();
    renderGoalDetail();
  });

  // РЕДАГУВАННЯ МЕТИ

  $("editGoalBtn").addEventListener("click", () => {
    const goal = getActiveGoal();

    if (!goal) return;

    $("goalDetailDialog").close();
    openGoalForm(goal);
  });

  // ВИДАЛЕННЯ МЕТИ

  $("deleteGoalBtn").addEventListener("click", () => {
    const goal = getActiveGoal();

    if (!goal) return;

    const answer = confirm(
      "Видалити мету «" + goal.name + "»?\n\nОсновний баланс не зміниться."
    );

    if (!answer) return;

    state.personalGoals = state.personalGoals.filter(
      item => item.id !== goal.id
    );

    state.goalTransactions = state.goalTransactions.filter(
      item => item.goalId !== goal.id
    );

    // Видалення мети не змінює основний баланс
    if (!saveState()) return;

    activeGoalId = null;

    $("goalDetailDialog").close();

    render();

    $("goalsDialog").showModal();
  });

  // ОСНОВНИЙ БАЛАНС

  function updateManageDialog() {
    const isUsd = activeCurrency === "usd";

    $("dialogEyebrow").textContent =
      isUsd ? "СКАРБНИЧКА USD" : "СКАРБНИЧКА UAH";

    $("dialogTitle").textContent =
      isUsd ? "Керування доларами" : "Керування гривнями";

    $("dialogBalance").textContent =
      money(state.balances[activeCurrency], activeCurrency);

    $("goalAmount").value =
      state.goals[activeCurrency] || "";
  }

  document.querySelectorAll("[data-open]").forEach(button => {
    button.addEventListener("click", () => {
      activeCurrency = button.dataset.open;

      updateManageDialog();

      $("manageDialog").showModal();
    });
  });

  $("operationForm").addEventListener("submit", event => {
    event.preventDefault();

    const amount = Number($("operationAmount").value);
    const type = $("operationType").value;

    if (!Number.isFinite(amount) || amount <= 0) {
      alert("Введіть коректну суму більше нуля.");
      return;
    }

    const balance = Number(state.balances[activeCurrency]) || 0;

    if (type === "subtract" && amount > balance) {
      alert("Недостатньо коштів у цій скарбничці.");
      return;
    }

    const oldBalance = balance;

    state.balances[activeCurrency] =
      Number((balance + (type === "add" ? amount : -amount)).toFixed(2));

    state.history.push({
      id: makeId(),
      currency: activeCurrency,
      type,
      amount: Number(amount.toFixed(2)),
      note: $("operationNote").value.trim(),
      timestamp: Date.now()
    });

    if (!saveState()) {
      state.balances[activeCurrency] = oldBalance;
      state.history.pop();
      return;
    }

    render();

    $("operationForm").reset();
    $("manageDialog").close();
  });

  $("saveGoalBtn").addEventListener("click", () => {
    const value = Number($("goalAmount").value);

    if (!Number.isFinite(value) || value < 0) {
      alert("Введіть коректну ціль.");
      return;
    }

    state.goals[activeCurrency] = Number(value.toFixed(2));

    if (saveState()) {
      render();
      updateManageDialog();
    }
  });

  // КУРС НБУ

  async function refreshNbuRate(silent = false) {
    const button = $("refreshRateBtn");

    if (!navigator.onLine) {
      $("rateStatus").textContent =
        "Офлайн · використовується збережений курс";

      if (!silent) {
        alert("Немає інтернету. Використовується останній збережений курс.");
      }

      return;
    }

    button.disabled = true;
    button.textContent = "Оновлення…";

    $("rateStatus").textContent = "Запит до НБУ…";

    try {
      const response = await fetch(NBU_URL, {
        cache: "no-store"
      });

      if (!response.ok) {
        throw new Error("Помилка відповіді НБУ");
      }

      const data = await response.json();

      if (!Array.isArray(data) || !data[0] || !Number(data[0].rate)) {
        throw new Error("Некоректні дані НБУ");
      }

      state.rate = Number(Number(data[0].rate).toFixed(4));
      state.rateSource = "nbu";
      state.rateDate = data[0].exchangedate || null;
      state.rateFetchedAt = Date.now();

      if (saveState()) {
        render();
        $("rateStatus").textContent = "Курс НБУ оновлено";
      }

    } catch (error) {
      $("rateStatus").textContent =
        "Не вдалося оновити · старий курс";

      if (!silent) {
        alert(
          "Не вдалося отримати курс НБУ.\n" +
          "Попередній курс залишився збереженим."
        );
      }

      console.error(error);

    } finally {
      button.disabled = false;
      button.textContent = "Оновити курс НБУ";
    }
  }

  $("refreshRateBtn").addEventListener("click", () => {
    refreshNbuRate(false);
  });

  $("exchangeRate").addEventListener("change", () => {
    const rate = Number($("exchangeRate").value);

    if (!Number.isFinite(rate) || rate <= 0) {
      alert("Курс має бути більшим за нуль.");
      render();
      return;
    }

    state.rate = Number(rate.toFixed(4));
    state.rateSource = "manual";
    state.rateDate = null;

    if (saveState()) render();
  });

  window.addEventListener("online", () => {
    refreshNbuRate(true);
  });

  // ЗАПУСК

  render();

  if ("serviceWorker" in navigator &&
      (location.protocol === "https:" || location.hostname === "localhost")) {

    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js")
        .then(() => {
          if (navigator.onLine) refreshNbuRate(true);
        })
        .catch(error => console.warn("Service Worker:", error));
    });

  } else if (navigator.onLine) {
    refreshNbuRate(true);
  }

})();
