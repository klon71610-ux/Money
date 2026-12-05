
"use strict";

/* =====================================
   OFFLINE SAVINGS
===================================== */

const STORAGE_KEY = "offline_savings_v6";
const RATE_KEY = "offline_savings_nbu_usd_v1";

const $ = id => document.getElementById(id);

const today = () => {
  const d = new Date();
  const offset = d.getTimezoneOffset();
  return new Date(d.getTime() - offset * 60000)
    .toISOString()
    .slice(0, 10);
};

const monthNow = () => today().slice(0, 7);

const uid = () =>
  Date.now().toString(36) +
  Math.random().toString(36).slice(2, 8);

const fmt = value =>
  Number(value || 0).toLocaleString("uk-UA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

const uah = value => fmt(value) + " ₴";
const usd = value => fmt(value) + " $";

/* =====================================
   DATA
===================================== */

function emptyState() {
  return {
    uah: 0,
    usd: 0,
    goals: [],
    expenses: [],
    apartment: [],
    history: []
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);

    if (!raw) return emptyState();

    const data = JSON.parse(raw);

    if (!data || typeof data !== "object") {
      return emptyState();
    }

    return {
      ...emptyState(),
      ...data,
      uah: Number(data.uah) || 0,
      usd: Number(data.usd) || 0,
      goals: Array.isArray(data.goals) ? data.goals : [],
      expenses: Array.isArray(data.expenses) ? data.expenses : [],
      apartment: Array.isArray(data.apartment) ? data.apartment : [],
      history: Array.isArray(data.history) ? data.history : []
    };
  } catch (error) {
    console.error("Помилка читання даних:", error);
    return emptyState();
  }
}

let state = loadState();
let rate = Number(localStorage.getItem(RATE_KEY)) || 0;

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    renderAll();
  } catch (error) {
    alert("Не вдалося зберегти дані. Перевір вільне місце у сховищі браузера.");
    console.error(error);
  }
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[c]);
}

function historyAdd(type, title, amount, currency = "UAH") {
  state.history.unshift({
    id: uid(),
    type,
    title,
    amount: Number(amount),
    currency,
    date: today()
  });

  state.history = state.history.slice(0, 500);
}

/* =====================================
   NAVIGATION
===================================== */

document.querySelectorAll(".tab").forEach(button => {
  button.addEventListener("click", () => {
    const target = button.dataset.tab;

    document.querySelectorAll(".tab").forEach(item => {
      item.classList.toggle("active", item === button);
    });

    document.querySelectorAll(".page").forEach(page => {
      page.classList.toggle("active", page.id === target);
    });
  });
});

/* =====================================
   MODALS
===================================== */

function showModal(id) {
  $(id).classList.remove("hidden");
}

function hideModal(id) {
  $(id).classList.add("hidden");
}

document.querySelectorAll("[data-close]").forEach(button => {
  button.addEventListener("click", () => {
    hideModal(button.dataset.close);
  });
});

document.querySelectorAll(".modal").forEach(modal => {
  modal.addEventListener("click", event => {
    if (event.target === modal) {
      hideModal(modal.id);
    }
  });
});

/* =====================================
   BALANCE DISPLAY
===================================== */

function renderBalance() {
  $("uahBalance").textContent = uah(state.uah);
  $("usdBalance").textContent = usd(state.usd);

  const total = rate > 0
    ? state.usd + state.uah / rate
    : state.usd;

  $("totalCapital").textContent = fmt(total) + " $";

  $("exchangeRate").textContent = rate > 0
    ? fmt(rate) + " ₴"
    : "Немає даних";
}

/* =====================================
   BALANCE OPERATIONS
===================================== */

function openBalance(currency) {
  $("balanceForm").reset();

  $("balanceCurrency").value = currency;

  if (currency === "UAH") {
    $("balanceModalTitle").textContent = "ОПЕРАЦІЇ З ГРИВНЕЮ";
    $("balanceModalCurrent").textContent = uah(state.uah);
    $("balanceAmountLabel").textContent = "Сума (₴)";
    $("balanceAmount").placeholder = "Сума у гривнях";
  } else {
    $("balanceModalTitle").textContent = "ОПЕРАЦІЇ З ДОЛАРОМ";
    $("balanceModalCurrent").textContent = usd(state.usd);
    $("balanceAmountLabel").textContent = "Сума ($)";
    $("balanceAmount").placeholder = "Сума у доларах";
  }

  showModal("balanceModal");
}

$("openUahBalance").addEventListener("click", () => {
  openBalance("UAH");
});

$("openUsdBalance").addEventListener("click", () => {
  openBalance("USD");
});

$("balanceForm").addEventListener("submit", event => {
  event.preventDefault();

  const currency = $("balanceCurrency").value;
  const action = $("balanceAction").value;
  const amount = Number($("balanceAmount").value);

  if (
    !["UAH", "USD"].includes(currency) ||
    !Number.isFinite(amount) ||
    amount <= 0
  ) {
    alert("Введи коректну суму.");
    return;
  }

  const key = currency === "UAH" ? "uah" : "usd";

  if (action === "add") {
    state[key] += amount;

    historyAdd(
      "Поповнення балансу",
      currency === "UAH"
        ? "Гривневий баланс"
        : "Доларовий баланс",
      amount,
      currency
    );
  } else {
    if (amount > state[key]) {
      alert("Недостатньо коштів на балансі.");
      return;
    }

    state[key] -= amount;

    historyAdd(
      "Зняття з балансу",
      currency === "UAH"
        ? "Гривневий баланс"
        : "Доларовий баланс",
      amount,
      currency
    );
  }

  hideModal("balanceModal");
  persist();
});

/* =====================================
   GOALS
===================================== */

function renderGoals() {
  const list = $("goalsList");

  if (!state.goals.length) {
    list.innerHTML =
      '<div class="empty">Немає створених цілей</div>';
    return;
  }

  list.innerHTML = state.goals.map(goal => {
    const amount = Number(goal.amount) || 0;
    const target = Number(goal.target) || 0;

    const percent = target > 0
      ? Math.min(100, amount / target * 100)
      : 0;

    return `
      <article class="goal-card">
        <div class="goal-head">
          <div class="goal-name">
            ${escapeHTML(goal.name)}
          </div>

          <button class="small-button"
            data-action="edit-goal"
            data-id="${escapeHTML(goal.id)}">
            РЕДАГУВАТИ
          </button>
        </div>

        <div class="goal-progress">
          <div style="width:${percent}%"></div>
        </div>

        <div class="goal-info">
          ${uah(amount)} / ${uah(target)} · ${percent.toFixed(1)}%
        </div>

        <div class="goal-actions">
          <button class="small-button"
            data-action="add-money"
            data-id="${escapeHTML(goal.id)}">
            + ПОПОВНИТИ
          </button>

          <button class="small-button"
            data-action="take-money"
            data-id="${escapeHTML(goal.id)}">
            − ЗНЯТИ
          </button>

          <button class="small-button danger"
            data-action="delete-goal"
            data-id="${escapeHTML(goal.id)}">
            ВИДАЛИТИ
          </button>
        </div>
      </article>
    `;
  }).join("");
}

$("newGoal").addEventListener("click", () => {
  $("goalForm").reset();
  $("goalId").value = "";
  $("goalModalTitle").textContent = "НОВА ЦІЛЬ";
  showModal("goalModal");
});

$("goalForm").addEventListener("submit", event => {
  event.preventDefault();

  const id = $("goalId").value;
  const name = $("goalName").value.trim();
  const target = Number($("goalTarget").value);

  if (!name || !Number.isFinite(target) || target <= 0) {
    return;
  }

  if (id) {
    const goal = state.goals.find(item =>
      String(item.id) === id
    );

    if (goal) {
      goal.name = name;
      goal.target = target;
    }
  } else {
    state.goals.push({
      id: uid(),
      name,
      target,
      amount: 0
    });
  }

  hideModal("goalModal");
  persist();
});

$("goalsList").addEventListener("click", event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;

  const id = button.dataset.id;
  const action = button.dataset.action;

  const goal = state.goals.find(item =>
    String(item.id) === id
  );

  if (!goal) return;

  if (action === "edit-goal") {
    $("goalId").value = id;
    $("goalName").value = goal.name;
    $("goalTarget").value = goal.target;
    $("goalModalTitle").textContent = "РЕДАГУВАТИ ЦІЛЬ";

    showModal("goalModal");
  }

  if (action === "delete-goal") {
    if (confirm("Видалити ціль? Основний баланс не зміниться.")) {
      state.goals = state.goals.filter(item =>
        String(item.id) !== id
      );

      persist();
    }
  }

  if (action === "add-money" || action === "take-money") {
    $("moneyForm").reset();
    $("moneyGoalId").value = id;
    $("moneyAction").value = action;

    $("moneyModalTitle").textContent =
      action === "add-money"
        ? "ПОПОВНЕННЯ ЦІЛІ"
        : "ЗНЯТТЯ З ЦІЛІ";

    showModal("moneyModal");
  }
});

$("moneyForm").addEventListener("submit", event => {
  event.preventDefault();

  const id = $("moneyGoalId").value;
  const action = $("moneyAction").value;
  const amount = Number($("moneyAmount").value);

  const goal = state.goals.find(item =>
    String(item.id) === id
  );

  if (!goal || !Number.isFinite(amount) || amount <= 0) {
    return;
  }

  if (action === "add-money") {
    goal.amount = Number(goal.amount || 0) + amount;
    state.uah += amount;

    historyAdd("Поповнення", goal.name, amount);
  } else {
    if (
      amount > Number(goal.amount || 0) ||
      amount > state.uah
    ) {
      alert("Недостатньо коштів.");
      return;
    }

    goal.amount = Number(goal.amount || 0) - amount;
    state.uah -= amount;

    historyAdd("Зняття", goal.name, amount);
  }

  hideModal("moneyModal");
  persist();
});

/* =====================================
   SAVINGS HISTORY
===================================== */

function renderHistory() {
  const list = $("historyList");

  if (!state.history.length) {
    list.innerHTML =
      '<div class="empty">Історія порожня</div>';
    return;
  }

  const groups = {};

  state.history.forEach(item => {
    const date = item.date || "Без дати";

    if (!groups[date]) groups[date] = [];

    groups[date].push(item);
  });

  const dates = Object.keys(groups).sort((a, b) =>
    b.localeCompare(a)
  );

  list.innerHTML = dates.map((date, index) => {
    const items = groups[date];

    const formattedDate = date === "Без дати"
      ? date
      : date.split("-").reverse().join(".");

    return `
      <details class="history-day" ${index === 0 ? "open" : ""}>
        <summary class="history-day-header">
          <div>
            <strong>${escapeHTML(formattedDate)}</strong>
            <small>${items.length} операцій</small>
          </div>
          <span class="history-arrow">⌄</span>
        </summary>

        <div class="history-day-operations">
          ${items.map(item => {
            const currency = item.currency === "USD"
              ? "USD"
              : "UAH";

            const amountText = currency === "USD"
              ? usd(item.amount)
              : uah(item.amount);

            const isWithdrawal =
              item.type === "Зняття" ||
              item.type === "Зняття з балансу";

            return `
              <div class="history-card">
                <div class="history-head">
                  <strong>${escapeHTML(item.title)}</strong>

                  <span class="${isWithdrawal ? "negative" : "positive"}">
                    ${isWithdrawal ? "−" : "+"}${amountText}
                  </span>
                </div>

                <small>${escapeHTML(item.type)}</small>
              </div>
            `;
          }).join("")}
        </div>
      </details>
    `;
  }).join("");
}

/* =====================================
   EXPENSES
===================================== */

function resetExpenseForm() {
  $("expenseForm").reset();
  $("expenseId").value = "";
  $("expenseDate").value = today();
}

$("expenseDate").value = today();
$("expenseMonthFilter").value = monthNow();

$("expenseForm").addEventListener("submit", event => {
  event.preventDefault();

  const id = $("expenseId").value;

  const item = {
    id: id || uid(),
    title: $("expenseTitle").value.trim(),
    category: $("expenseCategory").value,
    amount: Number($("expenseAmount").value),
    date: $("expenseDate").value,
    comment: $("expenseComment").value.trim()
  };

  if (
    !item.title ||
    !item.date ||
    !Number.isFinite(item.amount) ||
    item.amount <= 0
  ) {
    alert("Перевір введені дані.");
    return;
  }

  if (id) {
    const index = state.expenses.findIndex(row =>
      String(row.id) === id
    );

    if (index >= 0) {
      state.expenses[index] = item;
    }
  } else {
    state.expenses.push(item);
  }

  resetExpenseForm();
  persist();
});

/* =====================================
   DAILY + MONTHLY EXPENSE HISTORY
===================================== */

function renderExpenses() {
  const selected = $("expenseMonthFilter").value || monthNow();
  const selectedYear = selected.slice(0, 4);

  // Усі витрати вибраного місяця
  const monthItems = state.expenses.filter(item =>
    String(item.date || "").startsWith(selected)
  );

  // Витрати сьогодні
  const todayItems = state.expenses.filter(item =>
    item.date === today()
  );

  // Функція підрахунку
  const sum = items => items.reduce((total, item) =>
    total + (Number(item.amount) || 0), 0
  );

  // Сума за сьогодні
  $("expenseToday").textContent = uah(sum(todayItems));

  // Сума за вибраний місяць
  $("expenseMonth").textContent = uah(sum(monthItems));

  // Сума за вибраний рік
  const yearItems = state.expenses.filter(item =>
    String(item.date || "").startsWith(selectedYear)
  );

  $("expenseYear").textContent = uah(sum(yearItems));

  const list = $("expensesList");

  if (!monthItems.length) {
    list.innerHTML =
      '<div class="empty">Немає витрат за обраний місяць</div>';
    return;
  }

  // Групування витрат за датами
  const groups = {};

  monthItems.forEach(item => {
    const date = item.date || "Без дати";

    if (!groups[date]) {
      groups[date] = [];
    }

    groups[date].push(item);
  });

  // Сортування: нові дні зверху
  const dates = Object.keys(groups).sort((a, b) =>
    b.localeCompare(a)
  );

  // Виведення окремої історії кожного дня
  list.innerHTML = dates.map((date, index) => {
    const items = groups[date];

    // Сума витрат за день
    const dailyTotal = sum(items);

    const formattedDate = date === "Без дати"
      ? date
      : date.split("-").reverse().join(".");

    return `
      <details class="expense-day" ${index === 0 ? "open" : ""}>

        <summary class="expense-day-header">

          <div>
            <strong>${escapeHTML(formattedDate)}</strong>
            <small>${items.length} записів</small>
          </div>

          <div class="expense-day-total">
            ${uah(dailyTotal)}
            <span>⌄</span>
          </div>

        </summary>

        <div class="expense-day-records">

          ${items.map(item =>
            recordHTML(item, "expense")
          ).join("")}

          <div class="expense-day-footer">
            <span>РАЗОМ ЗА ДЕНЬ</span>
            <strong>${uah(dailyTotal)}</strong>
          </div>

        </div>
      </details>
    `;
  }).join("");
}

/* =====================================
   APARTMENT
===================================== */

$("apartmentDate").value = today();
$("apartmentMonth").value = monthNow();

$("apartmentForm").addEventListener("submit", event => {
  event.preventDefault();

  const id = $("apartmentId").value;

  const item = {
    id: id || uid(),
    category: $("apartmentCategory").value,
    amount: Number($("apartmentAmount").value),
    date: $("apartmentDate").value,
    comment: $("apartmentComment").value.trim()
  };

  if (
    !item.date ||
    !Number.isFinite(item.amount) ||
    item.amount <= 0
  ) {
    alert("Перевір введені дані.");
    return;
  }

  if (id) {
    const index = state.apartment.findIndex(row =>
      String(row.id) === id
    );

    if (index >= 0) {
      state.apartment[index] = item;
    }
  } else {
    state.apartment.push(item);
  }

  $("apartmentForm").reset();
  $("apartmentId").value = "";
  $("apartmentDate").value = today();

  persist();
});

function renderApartment() {
  const selected = $("apartmentMonth").value || monthNow();

  const list = state.apartment.filter(item =>
    String(item.date || "").startsWith(selected)
  );

  const total = list.reduce((sum, item) =>
    sum + (Number(item.amount) || 0), 0
  );

  $("apartmentTotal").textContent = uah(total);

  $("apartmentList").innerHTML = list.length
    ? list.slice().reverse()
        .map(item => recordHTML(item, "apartment"))
        .join("")
    : '<div class="empty">Немає записів за обраний місяць</div>';
}

/* =====================================
   RECORD HTML
===================================== */

function recordHTML(item, type) {
  const title = type === "expense"
    ? item.title
    : item.category;

  return `
    <article class="record-card">

      <div class="record-head">
        <div>
          <div class="record-title">
            ${escapeHTML(title)}
          </div>

          <div class="record-meta">
            ${escapeHTML(item.date)} ·
            ${escapeHTML(item.category || "")}
          </div>
        </div>

        <div class="record-amount">
          ${uah(item.amount)}
        </div>
      </div>

      ${item.comment
        ? `<div class="record-meta">${escapeHTML(item.comment)}</div>`
        : ""}

      <div class="record-actions">

        <button class="small-button"
          data-record-action="edit"
          data-type="${type}"
          data-id="${escapeHTML(item.id)}">
          РЕДАГУВАТИ
        </button>

        <button class="small-button danger"
          data-record-action="delete"
          data-type="${type}"
          data-id="${escapeHTML(item.id)}">
          ВИДАЛИТИ
        </button>

      </div>
    </article>
  `;
}

/* =====================================
   EDIT / DELETE RECORDS
===================================== */

document.addEventListener("click", event => {
  const button = event.target.closest("[data-record-action]");
  if (!button) return;

  const id = button.dataset.id;
  const type = button.dataset.type;
  const action = button.dataset.recordAction;

  const collection = type === "expense"
    ? state.expenses
    : state.apartment;

  const item = collection.find(row =>
    String(row.id) === id
  );

  if (!item) return;

  if (action === "delete") {
    if (!confirm("Видалити цей запис?")) return;

    if (type === "expense") {
      state.expenses = state.expenses.filter(row =>
        String(row.id) !== id
      );
    } else {
      state.apartment = state.apartment.filter(row =>
        String(row.id) !== id
      );
    }

    persist();
    return;
  }

  if (type === "expense") {
    $("expenseId").value = item.id;
    $("expenseTitle").value = item.title || "";
    $("expenseCategory").value = item.category || "Інше";
    $("expenseAmount").value = item.amount;
    $("expenseDate").value = item.date;
    $("expenseComment").value = item.comment || "";

    document.querySelector('[data-tab="expenses"]').click();
    $("expenseTitle").focus();
  } else {
    $("apartmentId").value = item.id;
    $("apartmentCategory").value = item.category || "Квартира";
    $("apartmentAmount").value = item.amount;
    $("apartmentDate").value = item.date;
    $("apartmentComment").value = item.comment || "";

    document.querySelector('[data-tab="apartment"]').click();
    $("apartmentAmount").focus();
  }
});

/* =====================================
   FILTERS
===================================== */

$("expenseMonthFilter").addEventListener("change", () => {
  renderExpenses();
});

$("apartmentMonth").addEventListener("change", () => {
  renderApartment();
});

/* =====================================
   NBU EXCHANGE RATE
===================================== */

async function updateRate() {
  try {
    const response = await fetch(
      "https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?valcode=USD&json",
      { cache: "no-store" }
    );

    if (!response.ok) {
      throw new Error("NBU error");
    }

    const data = await response.json();
    const newRate = Number(data?.[0]?.rate);

    if (!Number.isFinite(newRate) || newRate <= 0) {
      throw new Error("Invalid rate");
    }

    rate = newRate;

    localStorage.setItem(RATE_KEY, String(rate));

    renderBalance();

  } catch (error) {
    console.warn(
      "Курс НБУ недоступний. Використовується збережений курс."
    );

    renderBalance();
  }
}

/* =====================================
   SERVICE WORKER / OFFLINE
===================================== */

if (
  "serviceWorker" in navigator &&
  location.protocol.startsWith("http")
) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .catch(error => {
        console.error("Service Worker error:", error);
      });
  });
}

/* =====================================
   RENDER ALL
===================================== */

function renderAll() {
  renderBalance();
  renderGoals();
  renderHistory();
  renderExpenses();
  renderApartment();
}

/* =====================================
   START APPLICATION
===================================== */

renderAll();
updateRate();
