
const STORAGE_KEY = "offline_savings_v3";
const OLD_KEYS = ["offline_savings_v2", "offline_savings_v1"];

const NBU_URL =
  "https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?valcode=USD&json";

const $ = (id) => document.getElementById(id);

const dialogs = [
  "balanceDialog",
  "goalsDialog",
  "goalFormDialog",
  "goalDetailDialog",
  "goalOperationDialog"
];

let state = {
  usd: 0,
  uah: 0,
  rate: 0,
  rateUpdated: null,
  mainHistory: [],
  personalGoals: []
};

let balanceOperation = null;
let editingGoalId = null;
let activeGoalId = null;
let goalOperationType = null;

function createId() {
  return Date.now().toString(36) +
    Math.random().toString(36).slice(2, 8);
}

function money(value, currency) {
  const symbol = currency === "USD" ? "$" : "₴";

  return symbol + Number(value || 0).toLocaleString("uk-UA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function numberValue(value) {
  return Number(value || 0);
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function normalizeState(data) {
  return {
    usd: numberValue(data.usd),
    uah: numberValue(data.uah),
    rate: numberValue(data.rate),
    rateUpdated: data.rateUpdated || null,
    mainHistory: Array.isArray(data.mainHistory)
      ? data.mainHistory
      : [],
    personalGoals: Array.isArray(data.personalGoals)
      ? data.personalGoals.map(goal => ({
          id: goal.id || createId(),
          name: goal.name || "Нова ціль",
          target: numberValue(goal.target),
          currency: goal.currency === "UAH" ? "UAH" : "USD",
          collected: numberValue(goal.collected),
          goalTransactions: Array.isArray(goal.goalTransactions)
            ? goal.goalTransactions
            : []
        }))
      : []
  };
}

function loadState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);

    if (saved) {
      state = normalizeState(JSON.parse(saved));
      return;
    }

    for (const key of OLD_KEYS) {
      const oldData = localStorage.getItem(key);

      if (oldData) {
        state = normalizeState(JSON.parse(oldData));
        saveState();
        return;
      }
    }
  } catch (error) {
    console.error("Помилка завантаження даних:", error);
  }

  saveState();
}

function addMainHistory(currency, amount, type, note) {
  state.mainHistory.unshift({
    id: createId(),
    currency,
    amount,
    type,
    note: note || "",
    date: new Date().toISOString()
  });

  state.mainHistory = state.mainHistory.slice(0, 100);
}

function renderMain() {
  $("usdBalance").textContent = money(state.usd, "USD");
  $("uahBalance").textContent = money(state.uah, "UAH");

  const total =
    state.usd +
    (state.rate > 0 ? state.uah / state.rate : 0);

  $("totalUsd").textContent = money(total, "USD");

  $("exchangeRate").textContent =
    state.rate > 0
      ? state.rate.toFixed(2) + " ₴"
      : "Немає даних";

  $("rateUpdated").textContent =
    state.rateUpdated
      ? "Оновлено: " + new Date(state.rateUpdated).toLocaleString("uk-UA")
      : "Курс ще не отримано";

  renderMainHistory();
}

function renderMainHistory() {
  const container = $("mainHistory");

  if (!state.mainHistory.length) {
    container.innerHTML =
      '<div class="empty-state">Операцій поки немає</div>';
    return;
  }

  container.innerHTML = state.mainHistory.map(item => {
    const isAdd = item.type === "add";

    return `
      <div class="history-item">
        <div class="history-info">
          <strong>${isAdd ? "ПОПОВНЕННЯ" : "СПИСАННЯ"}</strong>
          <small>${escapeHTML(item.note || "Основний баланс")}</small>
          <small>${new Date(item.date).toLocaleString("uk-UA")}</small>
        </div>
        <div class="${isAdd ? "history-positive" : "history-negative"}">
          ${isAdd ? "+" : "−"}${money(item.amount, item.currency)}
        </div>
      </div>
    `;
  }).join("");
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

async function refreshRate() {
  const button = $("refreshRateBtn");
  button.disabled = true;
  button.textContent = "ОНОВЛЕННЯ...";

  try {
    const response = await fetch(NBU_URL, {
      cache: "no-store"
    });

    if (!response.ok) {
      throw new Error("Помилка відповіді НБУ");
    }

    const data = await response.json();

    if (!Array.isArray(data) || !data[0] || !data[0].rate) {
      throw new Error("Некоректні дані НБУ");
    }

    state.rate = Number(data[0].rate);
    state.rateUpdated = new Date().toISOString();

    saveState();
    renderMain();

    $("connectionStatus").textContent = "ONLINE";
  } catch (error) {
    console.warn("Не вдалося оновити курс:", error);

    $("connectionStatus").textContent = "OFFLINE MODE";

    if (!state.rate) {
      $("rateUpdated").textContent =
        "Немає інтернету та збереженого курсу";
    }
  } finally {
    button.disabled = false;
    button.textContent = "ОНОВИТИ КУРС";
  }
}

function openDialog(id) {
  const dialog = $(id);

  if (dialog && !dialog.open) {
    dialog.showModal();
  }
}

function closeDialog(id) {
  const dialog = $(id);

  if (dialog && dialog.open) {
    dialog.close();
  }
}

function openBalanceDialog(currency, action) {
  balanceOperation = { currency, action };

  $("balanceDialogTitle").textContent =
    action === "add"
      ? "ПОПОВНЕННЯ " + currency
      : action === "subtract"
        ? "СПИСАННЯ " + currency
        : "РЕДАГУВАННЯ " + currency;

  $("balanceCurrencyLabel").textContent = currency;
  $("balanceAmount").value =
    action === "edit" ? state[currency.toLowerCase()] : "";

  $("balanceNote").value = "";

  openDialog("balanceDialog");
}

function saveBalanceOperation() {
  if (!balanceOperation) return;

  const { currency, action } = balanceOperation;
  const key = currency.toLowerCase();
  const amount = numberValue($("balanceAmount").value);
  const note = $("balanceNote").value.trim();

  if (!Number.isFinite(amount) || amount < 0) {
    alert("Введіть коректну суму.");
    return;
  }

  if (action !== "edit" && amount <= 0) {
    alert("Сума має бути більшою за нуль.");
    return;
  }

  if (action === "edit") {
    state[key] = amount;
    addMainHistory(currency, amount, "add", "Ручне редагування балансу");
  } else if (action === "add") {
    state[key] += amount;
    addMainHistory(currency, amount, "add", note);
  } else {
    if (amount > state[key]) {
      alert("Недостатньо коштів на основному балансі.");
      return;
    }

    state[key] -= amount;
    addMainHistory(currency, amount, "subtract", note);
  }

  saveState();
  renderMain();
  closeDialog("balanceDialog");
  balanceOperation = null;
}

function renderGoals() {
  const container = $("goalsList");

  if (!state.personalGoals.length) {
    container.innerHTML =
      '<div class="empty-state">Цілей поки немає. Створіть першу ціль.</div>';
    return;
  }

  container.innerHTML = state.personalGoals.map(goal => {
    const percent = goal.target > 0
      ? Math.min(100, goal.collected / goal.target * 100)
      : 0;

    const remaining = Math.max(0, goal.target - goal.collected);

    return `
      <button class="goal-list-card" data-open-goal="${escapeHTML(goal.id)}">
        <div class="goal-list-top">
          <strong>${escapeHTML(goal.name)}</strong>
          <span>${percent.toFixed(1)}%</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${percent}%"></div>
        </div>
        <div class="goal-list-bottom">
          <span>${money(goal.collected, goal.currency)} / ${money(goal.target, goal.currency)}</span>
          <small>Залишилось: ${money(remaining, goal.currency)}</small>
        </div>
      </button>
    `;
  }).join("");
}

function createGoal() {
  editingGoalId = null;

  $("goalFormTitle").textContent = "НОВА ЦІЛЬ";
  $("goalName").value = "";
  $("goalTarget").value = "";
  $("goalCurrency").value = "USD";

  openDialog("goalFormDialog");
}

function editGoal() {
  const goal = getActiveGoal();
  if (!goal) return;

  editingGoalId = goal.id;

  $("goalFormTitle").textContent = "РЕДАГУВАТИ ЦІЛЬ";
  $("goalName").value = goal.name;
  $("goalTarget").value = goal.target;
  $("goalCurrency").value = goal.currency;

  openDialog("goalFormDialog");
}

function saveGoal() {
  const name = $("goalName").value.trim();
  const target = numberValue($("goalTarget").value);
  const currency = $("goalCurrency").value;

  if (!name) {
    alert("Введіть назву цілі.");
    return;
  }

  if (!Number.isFinite(target) || target <= 0) {
    alert("Введіть коректну цільову суму.");
    return;
  }

  if (editingGoalId) {
    const goal = state.personalGoals.find(
      item => item.id === editingGoalId
    );

    if (goal) {
      goal.name = name;
      goal.target = target;
      goal.currency = currency;
    }
  } else {
    state.personalGoals.push({
      id: createId(),
      name,
      target,
      currency,
      collected: 0,
      goalTransactions: []
    });
  }

  saveState();
  renderGoals();
  closeDialog("goalFormDialog");

  if (activeGoalId) {
    renderGoalDetail();
  }
}

function getActiveGoal() {
  return state.personalGoals.find(
    goal => goal.id === activeGoalId
  );
}

function openGoal(id) {
  activeGoalId = id;
  renderGoalDetail();

  closeDialog("goalsDialog");
  openDialog("goalDetailDialog");
}

function renderGoalDetail() {
  const goal = getActiveGoal();
  if (!goal) return;

  const remaining = Math.max(0, goal.target - goal.collected);
  const percent = goal.target > 0
    ? Math.min(100, goal.collected / goal.target * 100)
    : 0;

  $("detailGoalName").textContent = goal.name;
  $("detailCollected").textContent = money(goal.collected, goal.currency);
  $("detailTarget").textContent = money(goal.target, goal.currency);
  $("detailRemaining").textContent = money(remaining, goal.currency);
  $("detailProgress").style.width = percent + "%";
  $("detailPercent").textContent = percent.toFixed(1) + "% ВИКОНАНО";

  renderGoalHistory(goal);
}

function renderGoalHistory(goal) {
  const container = $("goalHistory");

  if (!goal.goalTransactions.length) {
    container.innerHTML =
      '<div class="empty-state">Історія цієї цілі порожня</div>';
    return;
  }

  container.innerHTML = goal.goalTransactions.map(item => {
    const isAdd = item.type === "add";

    return `
      <div class="history-item">
        <div class="history-info">
          <strong>${isAdd ? "ПОПОВНЕННЯ ЦІЛІ" : "ВІДНЯТТЯ З ЦІЛІ"}</strong>
          <small>${escapeHTML(item.note || "Операція з ціллю")}</small>
          <small>${new Date(item.date).toLocaleString("uk-UA")}</small>
        </div>
        <div class="${isAdd ? "history-positive" : "history-negative"}">
          ${isAdd ? "+" : "−"}${money(item.amount, goal.currency)}
        </div>
      </div>
    `;
  }).join("");
}

function openGoalOperation(type) {
  const goal = getActiveGoal();
  if (!goal) return;

  goalOperationType = type;

  $("goalOperationTitle").textContent =
    type === "add" ? "ПОПОВНЕННЯ ЦІЛІ" : "ВІДНЯТИ З ЦІЛІ";

  $("goalOperationAmount").value = "";
  $("goalOperationNote").value = "";

  $("goalOperationHint").textContent =
    "Валюта: " + goal.currency +
    ". Операція також змінить основний баланс.";

  openDialog("goalOperationDialog");
}

function saveGoalOperation() {
  const goal = getActiveGoal();
  if (!goal) return;

  const amount = numberValue($("goalOperationAmount").value);
  const note = $("goalOperationNote").value.trim();
  const key = goal.currency.toLowerCase();

  if (!Number.isFinite(amount) || amount <= 0) {
    alert("Введіть суму, більшу за нуль.");
    return;
  }

  if (goalOperationType === "add") {
    goal.collected += amount;
    state[key] += amount;

    addMainHistory(
      goal.currency,
      amount,
      "add",
      "Ціль: " + goal.name
    );
  } else {
    if (amount > goal.collected) {
      alert("Не можна відняти більше, ніж накопичено в цілі.");
      return;
    }

    if (amount > state[key]) {
      alert("Недостатньо коштів на основному балансі.");
      return;
    }

    goal.collected -= amount;
    state[key] -= amount;

    addMainHistory(
      goal.currency,
      amount,
      "subtract",
      "Віднімання з цілі: " + goal.name
    );
  }

  goal.goalTransactions.unshift({
    id: createId(),
    type: goalOperationType,
    amount,
    note,
    date: new Date().toISOString()
  });

  goal.goalTransactions = goal.goalTransactions.slice(0, 100);

  saveState();
  renderMain();
  renderGoals();
  renderGoalDetail();

  closeDialog("goalOperationDialog");
}

function deleteGoal() {
  const goal = getActiveGoal();
  if (!goal) return;

  const confirmed = confirm(
    'Видалити ціль "' + goal.name + '"?\n\n' +
    "Основний баланс не зміниться."
  );

  if (!confirmed) return;

  state.personalGoals = state.personalGoals.filter(
    item => item.id !== activeGoalId
  );

  activeGoalId = null;

  saveState();
  renderGoals();

  closeDialog("goalDetailDialog");
  openDialog("goalsDialog");
}

// EVENTS

document.querySelectorAll("[data-currency][data-action]").forEach(button => {
  button.addEventListener("click", () => {
    openBalanceDialog(
      button.dataset.currency,
      button.dataset.action
    );
  });
});

document.querySelectorAll("[data-close]").forEach(button => {
  button.addEventListener("click", () => {
    closeDialog(button.dataset.close);
  });
});

$("saveBalanceBtn").addEventListener("click", saveBalanceOperation);
$("refreshRateBtn").addEventListener("click", refreshRate);

$("openGoalsBtn").addEventListener("click", () => {
  renderGoals();
  openDialog("goalsDialog");
});

$("createGoalBtn").addEventListener("click", createGoal);
$("saveGoalBtn").addEventListener("click", saveGoal);

$("goalsList").addEventListener("click", event => {
  const button = event.target.closest("[data-open-goal]");
  if (button) openGoal(button.dataset.openGoal);
});

$("goalAddBtn").addEventListener("click", () => {
  openGoalOperation("add");
});

$("goalSubtractBtn").addEventListener("click", () => {
  openGoalOperation("subtract");
});

$("saveGoalOperationBtn").addEventListener("click", saveGoalOperation);
$("editGoalBtn").addEventListener("click", editGoal);
$("deleteGoalBtn").addEventListener("click", deleteGoal);

// Після збереження редагування цілі повертаємося до її вікна
$("goalFormDialog").addEventListener("close", () => {
  if (activeGoalId && state.personalGoals.some(g => g.id === activeGoalId)) {
    renderGoalDetail();
  }
});

loadState();
renderMain();
renderGoals();

if (navigator.onLine) {
  refreshRate();
}

window.addEventListener("online", () => {
  $("connectionStatus").textContent = "ONLINE";
  refreshRate();
});

window.addEventListener("offline", () => {
  $("connectionStatus").textContent = "OFFLINE MODE";
});
