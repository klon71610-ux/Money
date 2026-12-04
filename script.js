
"use strict";

/* =========================================
   OFFLINE SAVINGS v5
   ========================================= */

const STORAGE_KEY = "offline_savings_v5";

const OLD_KEYS = [
  "offline_savings_v4",
  "offline_savings_v3",
  "offline_savings_v2",
  "offline_savings_v1"
];

const MONTHS = [
  "Січень",
  "Лютий",
  "Березень",
  "Квітень",
  "Травень",
  "Червень",
  "Липень",
  "Серпень",
  "Вересень",
  "Жовтень",
  "Листопад",
  "Грудень"
];

const APARTMENT_CATEGORIES = [
  { key: "rent", label: "Оренда квартири" },
  { key: "electricity", label: "Світло" },
  { key: "gas", label: "Газ" },
  { key: "water", label: "Вода" },
  { key: "heating", label: "Опалення" },
  { key: "apartment", label: "Квартира" },
  { key: "internet", label: "Інтернет" }
];

const EXPENSE_CATEGORIES = [
  "Продукти",
  "Пальне",
  "Транспорт",
  "Комунальні",
  "Покупки",
  "Здоров'я",
  "Розваги",
  "Кафе та ресторани",
  "Зв'язок",
  "Інше"
];

/* =========================================
   ДОПОМІЖНІ ФУНКЦІЇ
   ========================================= */

function makeId() {
  return Date.now().toString(36) +
    Math.random().toString(36).slice(2, 9);
}

function numberValue(value) {
  const number = Number(value);

  return Number.isFinite(number) && number > 0
    ? number
    : 0;
}

function todayString() {
  const now = new Date();
  const local = new Date(
    now.getTime() - now.getTimezoneOffset() * 60000
  );

  return local.toISOString().slice(0, 10);
}

function money(value, currency = "UAH") {
  const amount = Number(value) || 0;

  if (currency === "USD") {
    return new Intl.NumberFormat("uk-UA", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(amount);
  }

  return new Intl.NumberFormat("uk-UA", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  }).format(amount) + " ₴";
}

function monthKey(year, month) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function selectedPeriod(prefix) {
  return {
    year: Number(
      document.getElementById(prefix + "Year").value
    ),
    month: Number(
      document.getElementById(prefix + "Month").value
    )
  };
}

function safeArray(value) {
  return Array.isArray(value) ? value : [];
}

/* =========================================
   СТРУКТУРА ДАНИХ
   ========================================= */

function emptyState() {
  return {
    usd: 0,
    uah: 0,

    rate: 0,
    rateUpdated: "",

    mainHistory: [],

    personalGoals: [],

    expenses: [],

    apartmentExpenses: {}
  };
}

function normalizeState(raw) {
  const result = emptyState();

  if (!raw || typeof raw !== "object") {
    return result;
  }

  result.usd = numberValue(raw.usd);
  result.uah = numberValue(raw.uah);

  result.rate = numberValue(raw.rate);

  result.rateUpdated =
    typeof raw.rateUpdated === "string"
      ? raw.rateUpdated
      : "";

  result.mainHistory = safeArray(raw.mainHistory);

  result.personalGoals = safeArray(raw.personalGoals)
    .map(goal => ({
      id: goal.id || makeId(),
      name: String(goal.name || "Нова ціль"),
      target: numberValue(goal.target),
      saved: numberValue(goal.saved)
    }));

  result.expenses = safeArray(raw.expenses)
    .map(item => ({
      id: item.id || makeId(),
      amount: numberValue(item.amount),
      category: String(item.category || "Інше"),
      title: String(item.title || ""),
      date: String(item.date || todayString()),
      comment: String(item.comment || "")
    }));

  const oldApartment = raw.apartmentExpenses;

  if (
    oldApartment &&
    typeof oldApartment === "object" &&
    !Array.isArray(oldApartment)
  ) {
    Object.entries(oldApartment).forEach(([key, values]) => {
      if (!/^\d{4}-\d{2}$/.test(key)) return;

      result.apartmentExpenses[key] = {};

      APARTMENT_CATEGORIES.forEach(category => {
        result.apartmentExpenses[key][category.key] =
          numberValue(values?.[category.key]);
      });
    });
  }

  return result;
}

/* =========================================
   ЗАВАНТАЖЕННЯ ТА ЗБЕРЕЖЕННЯ
   ========================================= */

function loadState() {
  try {
    const current = localStorage.getItem(STORAGE_KEY);

    if (current) {
      return normalizeState(JSON.parse(current));
    }

    for (const oldKey of OLD_KEYS) {
      const oldData = localStorage.getItem(oldKey);

      if (oldData) {
        const migrated = normalizeState(
          JSON.parse(oldData)
        );

        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify(migrated)
        );

        return migrated;
      }
    }
  } catch (error) {
    console.error("Помилка завантаження:", error);
  }

  return emptyState();
}

let state = loadState();

function saveState() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(state)
    );
  } catch (error) {
    console.error("Помилка збереження:", error);

    alert(
      "Не вдалося зберегти дані. Перевірте вільне місце на пристрої."
    );
  }
}

/* =========================================
   ПЕРЕМИКАННЯ РОЗДІЛІВ
   ========================================= */

function initTabs() {
  document.querySelectorAll(".tab").forEach(button => {
    button.addEventListener("click", () => {
      document.querySelectorAll(".tab")
        .forEach(tab => tab.classList.remove("active"));

      document.querySelectorAll(".page")
        .forEach(page => page.classList.remove("active"));

      button.classList.add("active");

      const page = document.getElementById(
        button.dataset.tab
      );

      if (page) {
        page.classList.add("active");
      }
    });
  });
}

/* =========================================
   ВИБІР РОКУ ТА МІСЯЦЯ
   ========================================= */

function initPeriodSelectors(prefix) {
  const yearSelect = document.getElementById(
    prefix + "Year"
  );

  const monthSelect = document.getElementById(
    prefix + "Month"
  );

  const now = new Date();
  const currentYear = Math.max(2026, now.getFullYear());

  yearSelect.innerHTML = "";
  monthSelect.innerHTML = "";

  for (
    let year = 2026;
    year <= currentYear + 10;
    year++
  ) {
    const option = document.createElement("option");

    option.value = year;
    option.textContent = year;

    yearSelect.appendChild(option);
  }

  MONTHS.forEach((name, index) => {
    const option = document.createElement("option");

    option.value = index + 1;
    option.textContent = name;

    monthSelect.appendChild(option);
  });

  yearSelect.value = currentYear;
  monthSelect.value = now.getMonth() + 1;

  function update() {
    if (prefix === "expense") {
      renderExpenses();
    }

    if (prefix === "apartment") {
      renderApartment();
    }
  }

  yearSelect.addEventListener("change", update);
  monthSelect.addEventListener("change", update);
}

/* =========================================
   ОСНОВНИЙ БАЛАНС
   ========================================= */

function renderSavings() {
  document.getElementById("uahBalance").textContent =
    money(state.uah);

  document.getElementById("usdBalance").textContent =
    money(state.usd, "USD");

  const total =
    state.uah + state.usd * state.rate;

  document.getElementById("totalBalance").textContent =
    money(total);

  document.getElementById("exchangeRate").textContent =
    state.rate
      ? state.rate.toFixed(2) + " ₴"
      : "—";

  document.getElementById("rateUpdated").textContent =
    state.rateUpdated
      ? "Оновлено: " + state.rateUpdated
      : "Курс не завантажено";

  renderGoals();
  renderMainHistory();
}

function addMainOperation(type) {
  const amount = numberValue(
    document.getElementById("balanceAmount").value
  );

  const currency =
    document.getElementById("balanceCurrency").value;

  if (!amount) {
    alert("Введіть суму більше нуля.");
    return;
  }

  const property =
    currency === "USD" ? "usd" : "uah";

  if (
    type === "subtract" &&
    state[property] < amount
  ) {
    alert("Недостатньо коштів на балансі.");
    return;
  }

  state[property] +=
    type === "add" ? amount : -amount;

  state.mainHistory.unshift({
    id: makeId(),
    date: todayString(),
    type,
    amount,
    currency,
    title:
      type === "add"
        ? "Поповнення балансу"
        : "Зняття з балансу"
  });

  document.getElementById("balanceAmount").value = "";

  saveState();
  renderSavings();
}

/* =========================================
   ІСТОРІЯ ОСНОВНОГО БАЛАНСУ
   ========================================= */

function renderMainHistory() {
  const container = document.getElementById(
    "mainHistory"
  );

  container.innerHTML = "";

  if (!state.mainHistory.length) {
    container.innerHTML =
      '<div class="empty">Історія операцій порожня</div>';

    return;
  }

  state.mainHistory.slice(0, 100).forEach(item => {
    const row = document.createElement("div");
    row.className = "history-item";

    const left = document.createElement("div");

    const title = document.createElement("strong");
    title.textContent = item.title || "Операція";

    const date = document.createElement("small");
    date.textContent = item.date || "";

    left.append(title, date);

    const right = document.createElement("strong");

    right.className =
      item.type === "add"
        ? "positive"
        : "negative";

    right.textContent =
      (item.type === "add" ? "+" : "−") +
      money(item.amount, item.currency);

    row.append(left, right);

    container.appendChild(row);
  });
}

/* =========================================
   ЦІЛІ
   ========================================= */

function renderGoals() {
  const container = document.getElementById(
    "goalsList"
  );

  container.innerHTML = "";

  if (!state.personalGoals.length) {
    container.innerHTML =
      '<div class="empty">Цілей поки немає. Створіть першу ціль.</div>';

    return;
  }

  state.personalGoals.forEach(goal => {
    const card = document.createElement("div");
    card.className = "goal-card";

    const percent = goal.target > 0
      ? Math.min(100, goal.saved / goal.target * 100)
      : 0;

    const top = document.createElement("div");
    top.className = "goal-top";

    const name = document.createElement("span");
    name.className = "goal-name";
    name.textContent = goal.name;

    const percentage = document.createElement("span");
    percentage.className = "muted";
    percentage.textContent = percent.toFixed(0) + "%";

    top.append(name, percentage);

    const numbers = document.createElement("div");
    numbers.className = "goal-numbers";

    numbers.textContent =
      money(goal.saved) +
      " з " +
      money(goal.target) +
      " · залишилось " +
      money(Math.max(0, goal.target - goal.saved));

    const progress = document.createElement("div");
    progress.className = "progress";

    const fill = document.createElement("div");
    fill.style.width = percent + "%";

    progress.appendChild(fill);

    const actions = document.createElement("div");
    actions.className = "goal-actions";

    const buttons = [
      ["+ ДОДАТИ", () => changeGoal(goal.id, "add")],
      ["− ВІДНЯТИ", () => changeGoal(goal.id, "subtract")],
      ["РЕДАГУВАТИ", () => editGoal(goal.id)],
      ["ВИДАЛИТИ", () => deleteGoal(goal.id)]
    ];

    buttons.forEach(([text, action]) => {
      const button = document.createElement("button");
      button.textContent = text;
      button.addEventListener("click", action);
      actions.appendChild(button);
    });

    card.append(
      top,
      numbers,
      progress,
      actions
    );

    container.appendChild(card);
  });
}

function createGoal() {
  const name = prompt("Назва нової цілі:");

  if (!name || !name.trim()) return;

  const target = numberValue(
    prompt("Цільова сума, ₴:")
  );

  if (!target) {
    alert("Вкажіть суму більше нуля.");
    return;
  }

  state.personalGoals.push({
    id: makeId(),
    name: name.trim(),
    target,
    saved: 0
  });

  saveState();
  renderGoals();
}

/*
  Поповнення цілі:
  збільшує ціль і основний баланс.

  Зменшення цілі:
  зменшує ціль і основний баланс.
*/

function changeGoal(id, type) {
  const goal = state.personalGoals.find(
    item => item.id === id
  );

  if (!goal) return;

  const amount = numberValue(
    prompt("Введіть суму, ₴:")
  );

  if (!amount) return;

  if (type === "subtract") {
    if (goal.saved < amount) {
      alert("У цілі недостатньо коштів.");
      return;
    }

    if (state.uah < amount) {
      alert("На основному балансі недостатньо гривень.");
      return;
    }
  }

  if (type === "add") {
    goal.saved += amount;
    state.uah += amount;
  } else {
    goal.saved -= amount;
    state.uah -= amount;
  }

  state.mainHistory.unshift({
    id: makeId(),
    date: todayString(),
    type: type === "add" ? "add" : "subtract",
    amount,
    currency: "UAH",
    title:
      type === "add"
        ? "Поповнення цілі: " + goal.name
        : "Зменшення цілі: " + goal.name
  });

  saveState();
  renderSavings();
}

function editGoal(id) {
  const goal = state.personalGoals.find(
    item => item.id === id
  );

  if (!goal) return;

  const name = prompt(
    "Нова назва цілі:",
    goal.name
  );

  if (name === null || !name.trim()) return;

  const targetInput = prompt(
    "Нова цільова сума, ₴:",
    goal.target
  );

  if (targetInput === null) return;

  const target = numberValue(targetInput);

  if (!target) {
    alert("Сума має бути більше нуля.");
    return;
  }

  goal.name = name.trim();
  goal.target = target;

  saveState();
  renderGoals();
}

function deleteGoal(id) {
  const goal = state.personalGoals.find(
    item => item.id === id
  );

  if (!goal) return;

  if (!confirm(
    `Видалити ціль "${goal.name}"? Основний баланс не зміниться.`
  )) {
    return;
  }

  state.personalGoals =
    state.personalGoals.filter(
      item => item.id !== id
    );

  saveState();
  renderGoals();
}

/* =========================================
   КУРС НБУ
   ========================================= */

async function updateExchangeRate() {
  const status = document.getElementById(
    "rateUpdated"
  );

  try {
    status.textContent = "Оновлення курсу...";

    const response = await fetch(
      "https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?valcode=USD&json",
      { cache: "no-store" }
    );

    if (!response.ok) {
      throw new Error("Помилка сервера НБУ");
    }

    const data = await response.json();

    if (
      !Array.isArray(data) ||
      !data[0] ||
      !Number(data[0].rate)
    ) {
      throw new Error("Невірний курс");
    }

    state.rate = Number(data[0].rate);
    state.rateUpdated =
      data[0].exchangedate || todayString();

    saveState();
    renderSavings();

  } catch (error) {
    console.warn("Курс НБУ недоступний:", error);

    status.textContent = state.rate
      ? "Офлайн · збережений курс"
      : "Немає з'єднання з НБУ";
  }
}

/* =========================================
   ЗАГАЛЬНІ ВИТРАТИ
   ========================================= */

function saveExpense() {
  const amount = numberValue(
    document.getElementById("expenseAmount").value
  );

  const category =
    document.getElementById("expenseCategory").value;

  const title =
    document.getElementById("expenseTitle").value.trim();

  const date =
    document.getElementById("expenseDate").value ||
    todayString();

  const comment =
    document.getElementById("expenseComment").value.trim();

  if (!amount) {
    alert("Введіть суму витрати.");
    return;
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    alert("Оберіть правильну дату.");
    return;
  }

  state.expenses.push({
    id: makeId(),
    amount,
    category,
    title,
    date,
    comment
  });

  document.getElementById("expenseAmount").value = "";
  document.getElementById("expenseTitle").value = "";
  document.getElementById("expenseComment").value = "";

  saveState();
  renderExpenses();
}

function expensesForMonth(year, month) {
  const prefix = monthKey(year, month);

  return state.expenses.filter(item =>
    item.date.startsWith(prefix)
  );
}

function renderExpenses() {
  const { year, month } = selectedPeriod("expense");

  const items = expensesForMonth(year, month);

  const total = items.reduce(
    (sum, item) => sum + item.amount,
    0
  );

  document.getElementById(
    "expenseMonthTotal"
  ).textContent = money(total);

  document.getElementById(
    "expenseCount"
  ).textContent = `${items.length} операцій`;

  const container = document.getElementById(
    "expenseDays"
  );

  container.innerHTML = "";

  const grouped = {};

  items.forEach(item => {
    if (!grouped[item.date]) {
      grouped[item.date] = [];
    }

    grouped[item.date].push(item);
  });

  const dates = Object.keys(grouped).sort(
    (a, b) => b.localeCompare(a)
  );

  if (!dates.length) {
    container.innerHTML =
      '<div class="empty">За цей місяць витрат немає</div>';
  }

  dates.forEach(date => {
    const dayItems = grouped[date];

    const dayTotal = dayItems.reduce(
      (sum, item) => sum + item.amount,
      0
    );

    const card = document.createElement("div");
    card.className = "day-card";

    const heading = document.createElement("div");
    heading.className = "day-heading";

    const dateText = document.createElement("span");
    dateText.textContent =
      new Date(date + "T12:00:00")
        .toLocaleDateString("uk-UA");

    const totalText = document.createElement("strong");
    totalText.textContent = money(dayTotal);

    heading.append(dateText, totalText);
    card.appendChild(heading);

    dayItems.forEach(item => {
      const entry = document.createElement("div");
      entry.className = "expense-entry";

      const info = document.createElement("div");

      const title = document.createElement("strong");
      title.textContent = item.title || item.category;

      const detail = document.createElement("div");
      detail.className = "muted";

      detail.textContent =
        item.title
          ? item.category +
            (item.comment ? " · " + item.comment : "")
          : (item.comment || item.category);

      info.append(title, detail);

      const right = document.createElement("div");
      right.style.textAlign = "right";

      const amount = document.createElement("strong");
      amount.className = "negative";
      amount.textContent = "− " + money(item.amount);

      const actions = document.createElement("div");
      actions.className = "entry-actions";

      const edit = document.createElement("button");
      edit.textContent = "Змінити";
      edit.addEventListener("click", () => {
        editExpense(item.id);
      });

      const remove = document.createElement("button");
      remove.textContent = "Видалити";
      remove.addEventListener("click", () => {
        deleteExpense(item.id);
      });

      actions.append(edit, remove);
      right.append(amount, actions);

      entry.append(info, right);
      card.appendChild(entry);
    });

    container.appendChild(card);
  });

  renderExpenseYear(year);
}

function editExpense(id) {
  const item = state.expenses.find(
    expense => expense.id === id
  );

  if (!item) return;

  const amountInput = prompt(
    "Нова сума, ₴:",
    item.amount
  );

  if (amountInput === null) return;

  const amount = numberValue(amountInput);

  if (!amount) {
    alert("Сума має бути більше нуля.");
    return;
  }

  const title = prompt(
    "Назва покупки:",
    item.title
  );

  if (title === null) return;

  const comment = prompt(
    "Коментар:",
    item.comment
  );

  if (comment === null) return;

  const date = prompt(
    "Дата у форматі РРРР-ММ-ДД:",
    item.date
  );

  if (date === null) return;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    alert("Неправильний формат дати.");
    return;
  }

  item.amount = amount;
  item.title = title.trim();
  item.comment = comment.trim();
  item.date = date;

  saveState();
  renderExpenses();
}

function deleteExpense(id) {
  if (!confirm("Видалити цю витрату?")) {
    return;
  }

  state.expenses = state.expenses.filter(
    item => item.id !== id
  );

  saveState();
  renderExpenses();
}

function renderExpenseYear(year) {
  const yearItems = state.expenses.filter(
    item => item.date.startsWith(String(year))
  );

  const total = yearItems.reduce(
    (sum, item) => sum + item.amount,
    0
  );

  document.getElementById(
    "expenseYearTotal"
  ).textContent = money(total);

  const container = document.getElementById(
    "expenseYearMonths"
  );

  container.innerHTML = "";

  MONTHS.forEach((name, index) => {
    const month = index + 1;

    const sum = yearItems
      .filter(item =>
        Number(item.date.slice(5, 7)) === month
      )
      .reduce((value, item) => value + item.amount, 0);

    const row = document.createElement("div");
    row.className = "month-stat";

    const label = document.createElement("span");
    label.textContent = name;

    const amount = document.createElement("strong");
    amount.textContent = money(sum);

    row.append(label, amount);
    container.appendChild(row);
  });
}

/* =========================================
   ВИТРАТИ НА КВАРТИРУ
   ========================================= */

function getApartmentRecord(key) {
  if (
    !state.apartmentExpenses[key] ||
    typeof state.apartmentExpenses[key] !== "object"
  ) {
    state.apartmentExpenses[key] = {};
  }

  const record = state.apartmentExpenses[key];

  APARTMENT_CATEGORIES.forEach(category => {
    record[category.key] = numberValue(
      record[category.key]
    );
  });

  return record;
}

function apartmentSum(record) {
  return APARTMENT_CATEGORIES.reduce(
    (sum, category) => {
      return sum + numberValue(
        record[category.key]
      );
    },
    0
  );
}

function renderApartment() {
  const { year, month } =
    selectedPeriod("apartment");

  const key = monthKey(year, month);

  const record = getApartmentRecord(key);

  const container = document.getElementById(
    "apartmentFields"
  );

  container.innerHTML = "";

  APARTMENT_CATEGORIES.forEach(category => {
    const wrapper = document.createElement("div");
    wrapper.className = "apartment-field";

    const label = document.createElement("label");
    label.textContent = category.label;

    const input = document.createElement("input");

    input.type = "number";
    input.min = "0";
    input.step = "0.01";
    input.inputMode = "decimal";
    input.placeholder = "0.00";

    input.value =
      record[category.key] || "";

    input.addEventListener("input", () => {
      if (
        input.value !== "" &&
        Number(input.value) < 0
      ) {
        input.value = "0";
      }

      record[category.key] =
        numberValue(input.value);

      saveState();

      updateApartmentTotals(record);
      renderApartmentYear(year);
    });

    wrapper.append(label, input);
    container.appendChild(wrapper);
  });

  updateApartmentTotals(record);
  renderApartmentYear(year);
}

function updateApartmentTotals(record) {
  const total = apartmentSum(record);

  document.getElementById(
    "apartmentTotal"
  ).textContent = money(total);

  document.getElementById(
    "apartmentTotalBottom"
  ).textContent = money(total);
}

function renderApartmentYear(year) {
  let yearTotal = 0;

  const container = document.getElementById(
    "apartmentYearMonths"
  );

  container.innerHTML = "";

  MONTHS.forEach((name, index) => {
    const key = monthKey(year, index + 1);

    const record =
      state.apartmentExpenses[key] || {};

    const sum = apartmentSum(record);

    yearTotal += sum;

    const row = document.createElement("div");
    row.className = "month-stat";

    const label = document.createElement("span");
    label.textContent = name;

    const amount = document.createElement("strong");
    amount.textContent = money(sum);

    row.append(label, amount);
    container.appendChild(row);
  });

  document.getElementById(
    "apartmentYearTotal"
  ).textContent = money(yearTotal);
}

/* =========================================
   ОЧИЩЕННЯ ІСТОРІЇ
   ========================================= */

function clearMainHistory() {
  if (!confirm("Очистити історію операцій? Баланси не зміняться.")) {
    return;
  }

  state.mainHistory = [];

  saveState();
  renderMainHistory();
}

/* =========================================
   ЗАПУСК ПРОГРАМИ
   ========================================= */

function init() {
  initTabs();

  initPeriodSelectors("expense");
  initPeriodSelectors("apartment");

  document.getElementById(
    "expenseDate"
  ).value = todayString();

  document.getElementById(
    "addBalance"
  ).addEventListener("click", () => {
    addMainOperation("add");
  });

  document.getElementById(
    "subtractBalance"
  ).addEventListener("click", () => {
    addMainOperation("subtract");
  });

  document.getElementById(
    "addGoal"
  ).addEventListener("click", createGoal);

  document.getElementById(
    "clearHistory"
  ).addEventListener("click", clearMainHistory);

  document.getElementById(
    "saveExpense"
  ).addEventListener("click", saveExpense);

  renderSavings();
  renderExpenses();
  renderApartment();

  updateExchangeRate();
}

document.addEventListener(
  "DOMContentLoaded",
  init
);

/* =========================================
   АВТОНОМНА РОБОТА
   ========================================= */

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .catch(error => {
        console.warn(
          "Service Worker:",
          error
        );
      });
  });
}
