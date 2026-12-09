
"use strict";

/* =====================================
   OFFLINE SAVINGS
   IndexedDB + Supabase
===================================== */

const STORAGE_KEY = "offline_savings_v6";
const RATE_KEY = "offline_savings_nbu_usd_v1";

const DB_NAME = "offline_savings_database";
const DB_VERSION = 1;
const DB_STORE = "app_data";
const DB_RECORD_ID = "main";

const $ = id => document.getElementById(id);

/* =====================================
   DATE / HELPERS
===================================== */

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

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[c]);
}

/* =====================================
   EMPTY / NORMALIZE DATA
===================================== */

function emptyState() {
  return {
    uah: 0,
    usd: 0,
    goals: [],
    expenses: [],
    apartment: [],
    history: [],
    familySyncQueue: []
  };
}

function normalizeState(data) {
  if (!data || typeof data !== "object") {
    return emptyState();
  }

  return {
    ...emptyState(),
    ...data,

    uah: Number(data.uah) || 0,
    usd: Number(data.usd) || 0,

    goals: Array.isArray(data.goals)
      ? data.goals
      : [],

    expenses: Array.isArray(data.expenses)
      ? data.expenses
      : [],

    apartment: Array.isArray(data.apartment)
      ? data.apartment
      : [],

    history: Array.isArray(data.history)
      ? data.history
      : [],

    familySyncQueue: Array.isArray(data.familySyncQueue)
      ? data.familySyncQueue
      : []
  };
}

let state = emptyState();
let rate = 0;

let database = null;
let storageMode = "indexedDB";

/* =====================================
   EXCHANGE RATE CACHE
===================================== */

try {
  rate = Number(localStorage.getItem(RATE_KEY)) || 0;
} catch (error) {
  console.warn("Не вдалося прочитати курс:", error);
}

/* =====================================
   INDEXEDDB
===================================== */

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB не підтримується браузером."));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = event => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains(DB_STORE)) {
        db.createObjectStore(DB_STORE, {
          keyPath: "id"
        });
      }
    };

    request.onsuccess = () => {
      database = request.result;

      database.onversionchange = () => {
        database.close();
        database = null;
      };

      resolve(database);
    };

    request.onerror = () => {
      reject(
        request.error ||
        new Error("Не вдалося відкрити IndexedDB.")
      );
    };

    request.onblocked = () => {
      console.warn(
        "IndexedDB заблокована іншою вкладкою."
      );
    };
  });
}

function readDatabaseState() {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(
      DB_STORE,
      "readonly"
    );

    const store = transaction.objectStore(DB_STORE);
    const request = store.get(DB_RECORD_ID);

    request.onsuccess = () => {
      resolve(request.result || null);
    };

    request.onerror = () => {
      reject(
        request.error ||
        new Error("Не вдалося прочитати IndexedDB.")
      );
    };
  });
}

function writeDatabaseState(data) {
  return new Promise((resolve, reject) => {
    if (!database) {
      reject(new Error("База IndexedDB не відкрита."));
      return;
    }

    const transaction = database.transaction(
      DB_STORE,
      "readwrite"
    );

    const store = transaction.objectStore(DB_STORE);

    store.put({
      id: DB_RECORD_ID,
      data,
      updatedAt: new Date().toISOString()
    });

    transaction.oncomplete = () => resolve(true);

    transaction.onerror = () => {
      reject(
        transaction.error ||
        new Error("Помилка запису IndexedDB.")
      );
    };

    transaction.onabort = () => {
      reject(
        transaction.error ||
        new Error("Запис IndexedDB перервано.")
      );
    };
  });
}

/* =====================================
   AUTOMATIC MIGRATION
===================================== */

function readOldLocalData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);

    if (!raw) return null;

    const parsed = JSON.parse(raw);

    if (!parsed || typeof parsed !== "object") {
      return null;
    }

    return normalizeState(parsed);

  } catch (error) {
    console.error(
      "Помилка читання старих даних:",
      error
    );

    return null;
  }
}

async function initializeStorage() {
  try {
    await openDatabase();

    const savedRecord = await readDatabaseState();

    if (savedRecord && savedRecord.data) {
      state = normalizeState(savedRecord.data);

      console.info(
        "OFFLINE SAVINGS: дані завантажено з IndexedDB."
      );

      return;
    }

    const oldData = readOldLocalData();

    if (oldData) {
      state = oldData;

      await writeDatabaseState(state);

      console.info(
        "OFFLINE SAVINGS: перенесення LocalStorage → IndexedDB успішне."
      );

      console.info(
        "Старі дані LocalStorage залишені як резервна копія."
      );

      return;
    }

    state = emptyState();

    await writeDatabaseState(state);

    console.info(
      "OFFLINE SAVINGS: створено нове IndexedDB сховище."
    );

  } catch (error) {
    console.error(
      "ПОМИЛКА INDEXEDDB:",
      error
    );

    /*
      Резервний режим.
      Якщо IndexedDB недоступна, застосунок
      тимчасово продовжує роботу з LocalStorage.
    */

    storageMode = "localStorage";

    state = readOldLocalData() || emptyState();

    console.warn(
      "OFFLINE SAVINGS: використовується резервний LocalStorage."
    );

    alert(
      "Не вдалося відкрити IndexedDB.\n\n" +
      "Застосунок тимчасово використовує старе сховище LocalStorage.\n\n" +
      "Дані не видаляються."
    );
  }
}

const storageReady = initializeStorage();

/* =====================================
   SAVE DATA
===================================== */

async function persist() {
  await storageReady;

  try {
    const snapshot = normalizeState(state);

    if (storageMode === "indexedDB" && database) {
      await writeDatabaseState(snapshot);
    } else {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(snapshot)
      );
    }

    console.info(
      "OFFLINE SAVINGS: дані збережено",
      storageMode
    );

    try {
      renderAll();
    } catch (renderError) {
      console.error(
        "ПОМИЛКА ВІДОБРАЖЕННЯ:",
        renderError
      );

      alert(
        "Дані збережено, але виникла помилка відображення:\n" +
        renderError.message
      );
    }

    return true;

  } catch (error) {
    console.error(
      "ПОМИЛКА ЗБЕРЕЖЕННЯ:",
      error
    );

    alert(
      "Не вдалося зберегти дані.\n\n" +
      "Помилка: " + error.name + "\n" +
      error.message +
      "\n\nНе очищай сховище браузера."
    );

    return false;
  }
}

/* =====================================
   AUTOMATIC FAMILY EXPENSE SYNC
   SUPABASE — INSERT / UPDATE / DELETE
===================================== */

let familySyncRunning = false;

async function getFamilySyncContext() {
  const client = window.supabaseClient;

  if (!client) {
    throw new Error("Supabase не підключений.");
  }

  const { data, error: authError } = await client.auth.getUser();
  if (authError) throw authError;

  const user = data?.user;
  if (!user) {
    throw new Error("Спочатку увійди у спільний кабінет.");
  }

  const { data: memberships, error: membershipError } = await client
    .from("wallet_members")
    .select("wallet_id")
    .eq("user_id", user.id)
    .is("left_at", null);

  if (membershipError) throw membershipError;

  if (!memberships || memberships.length === 0) {
    throw new Error("Не знайдено активного сімейного гаманця.");
  }

  if (memberships.length !== 1) {
    throw new Error("Знайдено декілька активних гаманців.");
  }

  return {
    client,
    user,
    walletId: memberships[0].wallet_id
  };
}

function getFamilyExpensePayload(item, sourceType, userId, walletId) {
  const sourceId = `${sourceType}:${item.id}`;

  return {
    wallet_id: walletId,
    created_by: userId,
    paid_by: userId,
    source_local_id: sourceId,
    title: sourceType === "expense"
      ? item.title
      : `Витрати на дім — ${item.category}`,
    category: item.category,
    amount: Number(item.amount),
    currency: "UAH",
    expense_date: item.date,
    note: item.comment || null
  };
}

function queueFamilyExpenseOperation(action, item, sourceType) {
  const sourceLocalId = `${sourceType}:${item.id}`;
  const existingIndex = state.familySyncQueue.findIndex(operation =>
    operation.sourceLocalId === sourceLocalId
  );

  const operation = {
    id: existingIndex >= 0
      ? state.familySyncQueue[existingIndex].id
      : uid(),
    action,
    sourceType,
    sourceLocalId,
    payload: action === "update"
      ? {
          title: sourceType === "expense"
            ? item.title
            : `Витрати на дім — ${item.category}`,
          category: item.category,
          amount: Number(item.amount),
          currency: "UAH",
          expense_date: item.date,
          note: item.comment || null
        }
      : null
  };

  if (existingIndex >= 0) {
    state.familySyncQueue[existingIndex] = operation;
  } else {
    state.familySyncQueue.push(operation);
  }
}

async function syncFamilyInsert(item, sourceType, context) {
  const payload = getFamilyExpensePayload(
    item,
    sourceType,
    context.user.id,
    context.walletId
  );

  const { error } = await context.client
    .from("shared_expenses")
    .insert(payload);

  if (error?.code === "23505") {
    // Запис уже є (наприклад, після перерваної синхронізації).
    // Оновлюємо саме пов'язаний локальний запис.
    const { data: updated, error: updateError } = await context.client
      .from("shared_expenses")
      .update({
        title: payload.title,
        category: payload.category,
        amount: payload.amount,
        currency: payload.currency,
        expense_date: payload.expense_date,
        note: payload.note
      })
      .eq("wallet_id", context.walletId)
      .eq("source_local_id", payload.source_local_id)
      .eq("created_by", context.user.id)
      .select("id");

    if (updateError) throw updateError;
    if (!updated?.length) {
      throw new Error("Пов’язаний запис існує, але його не вдалося оновити.");
    }
    return true;
  }

  if (error) throw error;
  return true;
}

async function syncFamilyUpdate(operation, context) {
  const { data: updated, error } = await context.client
    .from("shared_expenses")
    .update(operation.payload)
    .eq("wallet_id", context.walletId)
    .eq("source_local_id", operation.sourceLocalId)
    .eq("created_by", context.user.id)
    .select("id");

  if (error) throw error;

  if (!updated?.length) {
    throw new Error(
      "Не знайдено пов’язаний запис у спільному гаманці. Новий запис не створювався, щоб не зробити дублікат."
    );
  }

  return true;
}

async function syncFamilyDelete(operation, context) {
  const { data: existing, error: findError } = await context.client
    .from("shared_expenses")
    .select("id, created_by")
    .eq("wallet_id", context.walletId)
    .eq("source_local_id", operation.sourceLocalId)
    .maybeSingle();

  if (findError) throw findError;
  if (!existing) return true;

  if (existing.created_by !== context.user.id) {
    throw new Error("Пов’язаний запис створений іншим учасником. Видалення скасовано.");
  }

  const { error: deleteError } = await context.client
    .from("shared_expenses")
    .delete()
    .eq("id", existing.id)
    .eq("wallet_id", context.walletId)
    .eq("created_by", context.user.id);

  if (deleteError) throw deleteError;
  return true;
}

async function syncPendingFamilyExpenses() {
  await storageReady;
  if (familySyncRunning) return;

  familySyncRunning = true;

  try {
    const pending = [
      ...state.expenses
        .filter(item => item.familySyncPending)
        .map(item => ({ item, type: "expense" })),
      ...state.apartment
        .filter(item => item.familySyncPending)
        .map(item => ({ item, type: "apartment" }))
    ];

    let context = null;

    if (pending.length || state.familySyncQueue.length) {
      context = await getFamilySyncContext();
    }

    for (const entry of pending) {
      try {
        await syncFamilyInsert(entry.item, entry.type, context);

        const collection = entry.type === "expense"
          ? state.expenses
          : state.apartment;
        const current = collection.find(item =>
          String(item.id) === String(entry.item.id)
        );

        if (current) {
          current.familySyncPending = false;
          current.familySynced = true;
          await persist();
        }
      } catch (error) {
        console.error("Family expense sync error:", error);
      }
    }

    while (state.familySyncQueue.length) {
      const operation = state.familySyncQueue[0];

      try {
        if (operation.action === "delete") {
          await syncFamilyDelete(operation, context);
        } else if (operation.action === "update") {
          await syncFamilyUpdate(operation, context);

          const localId = operation.sourceLocalId.slice(
            operation.sourceType.length + 1
          );
          const collection = operation.sourceType === "expense"
            ? state.expenses
            : state.apartment;
          const current = collection.find(item =>
            String(item.id) === String(localId)
          );

          if (current) {
            current.familySyncPending = false;
            current.familySynced = true;
          }
        }

        state.familySyncQueue.shift();
        await persist();
      } catch (error) {
        console.error("Family expense change sync error:", error);
        // Не видаляємо операцію з черги: наступний запуск повторить її.
        break;
      }
    }
  } catch (error) {
    console.error("Family expense sync context error:", error);
  } finally {
    familySyncRunning = false;
  }
}

/* =====================================
   HISTORY HELPER
===================================== */

function historyAdd(
  type,
  title,
  amount,
  currency = "UAH"
) {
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
      item.classList.toggle(
        "active",
        item === button
      );
    });

    document.querySelectorAll(".page").forEach(page => {
      page.classList.toggle(
        "active",
        page.id === target
      );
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

  $("totalCapital").textContent =
    fmt(total) + " $";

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
    $("balanceModalTitle").textContent =
      "ОПЕРАЦІЇ З ГРИВНЕЮ";

    $("balanceModalCurrent").textContent =
      uah(state.uah);

    $("balanceAmountLabel").textContent =
      "Сума (₴)";

    $("balanceAmount").placeholder =
      "Сума у гривнях";

  } else {
    $("balanceModalTitle").textContent =
      "ОПЕРАЦІЇ З ДОЛАРОМ";

    $("balanceModalCurrent").textContent =
      usd(state.usd);

    $("balanceAmountLabel").textContent =
      "Сума ($)";

    $("balanceAmount").placeholder =
      "Сума у доларах";
  }

  showModal("balanceModal");
}

$("openUahBalance").addEventListener("click", () => {
  openBalance("UAH");
});

$("openUsdBalance").addEventListener("click", () => {
  openBalance("USD");
});

$("balanceForm").addEventListener(
  "submit",
  async event => {
    event.preventDefault();
    await storageReady;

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

    const key = currency === "UAH"
      ? "uah"
      : "usd";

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

    if (await persist()) {
      hideModal("balanceModal");
    }
  }
);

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
          ${uah(amount)} / ${uah(target)} ·
          ${percent.toFixed(1)}%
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

$("goalForm").addEventListener(
  "submit",
  async event => {
    event.preventDefault();
    await storageReady;

    const id = $("goalId").value;
    const name = $("goalName").value.trim();
    const target = Number($("goalTarget").value);

    if (
      !name ||
      !Number.isFinite(target) ||
      target <= 0
    ) {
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

    if (await persist()) {
      hideModal("goalModal");
    }
  }
);

$("goalsList").addEventListener(
  "click",
  async event => {
    await storageReady;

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

      $("goalModalTitle").textContent =
        "РЕДАГУВАТИ ЦІЛЬ";

      showModal("goalModal");
    }

    if (action === "delete-goal") {
      if (
        confirm(
          "Видалити ціль? Основний баланс не зміниться."
        )
      ) {
        state.goals = state.goals.filter(item =>
          String(item.id) !== id
        );

        await persist();
      }
    }

    if (
      action === "add-money" ||
      action === "take-money"
    ) {
      $("moneyForm").reset();
      $("moneyGoalId").value = id;
      $("moneyAction").value = action;

      $("moneyModalTitle").textContent =
        action === "add-money"
          ? "ПОПОВНЕННЯ ЦІЛІ"
          : "ЗНЯТТЯ З ЦІЛІ";

      showModal("moneyModal");
    }
  }
);

$("moneyForm").addEventListener(
  "submit",
  async event => {
    event.preventDefault();
    await storageReady;

    const id = $("moneyGoalId").value;
    const action = $("moneyAction").value;
    const amount = Number($("moneyAmount").value);

    const goal = state.goals.find(item =>
      String(item.id) === id
    );

    if (
      !goal ||
      !Number.isFinite(amount) ||
      amount <= 0
    ) {
      return;
    }

    if (action === "add-money") {
      goal.amount =
        Number(goal.amount || 0) + amount;

      state.uah += amount;

      historyAdd(
        "Поповнення",
        goal.name,
        amount
      );

    } else {
      if (
        amount > Number(goal.amount || 0) ||
        amount > state.uah
      ) {
        alert("Недостатньо коштів.");
        return;
      }

      goal.amount =
        Number(goal.amount || 0) - amount;

      state.uah -= amount;

      historyAdd(
        "Зняття",
        goal.name,
        amount
      );
    }

    if (await persist()) {
      hideModal("moneyModal");
    }
  }
);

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

    if (!groups[date]) {
      groups[date] = [];
    }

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
      <details class="history-day"
        ${index === 0 ? "open" : ""}>

        <summary class="history-day-header">

          <div>
            <strong>
              ${escapeHTML(formattedDate)}
            </strong>

            <small>
              ${items.length} операцій
            </small>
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

                  <strong>
                    ${escapeHTML(item.title)}
                  </strong>

                  <span class="${
                    isWithdrawal
                      ? "negative"
                      : "positive"
                  }">
                    ${isWithdrawal ? "−" : "+"}${amountText}
                  </span>

                </div>

                <small>
                  ${escapeHTML(item.type)}
                </small>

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

$("expenseForm").addEventListener(
  "submit",
  async event => {
    event.preventDefault();
    await storageReady;

    const id = $("expenseId").value;
    const isNew = !id;

    const item = {
      id: id || uid(),
      title: $("expenseTitle").value.trim(),
      category: $("expenseCategory").value,
      amount: Number($("expenseAmount").value),
      date: $("expenseDate").value,
      comment: $("expenseComment").value.trim(),
      familySyncPending: isNew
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

    let previousItem = null;
    let previousIndex = -1;
    const previousFamilySyncQueue = state.familySyncQueue.map(operation => ({
      ...operation,
      payload: operation.payload ? { ...operation.payload } : null
    }));

    if (id) {
      previousIndex = state.expenses.findIndex(row =>
        String(row.id) === id
      );

      if (previousIndex >= 0) {
        previousItem = state.expenses[previousIndex];

        item.familySyncPending =
          previousItem.familySyncPending || false;

        item.familySynced =
          previousItem.familySynced || false;

        state.expenses[previousIndex] = item;

        queueFamilyExpenseOperation("update", item, "expense");

      } else {
        alert("Запис не знайдено.");
        return;
      }

    } else {
      state.expenses.push(item);
    }

    if (!(await persist())) {
      if (isNew) {
        state.expenses = state.expenses.filter(row =>
          String(row.id) !== String(item.id)
        );
      } else if (previousIndex >= 0) {
        state.expenses[previousIndex] = previousItem;
      }
      state.familySyncQueue = previousFamilySyncQueue;

      renderAll();
      return;
    }

    resetExpenseForm();

    await syncPendingFamilyExpenses();

    if (!isNew && state.familySyncQueue.some(operation =>
      operation.sourceLocalId === `expense:${item.id}`
    )) {
      alert("Зміни збережено на пристрої, але ще не передано до спільного гаманця. Синхронізація повториться автоматично.");
    }

    if (isNew) {
      const saved = state.expenses.find(row =>
        String(row.id) === String(item.id)
      );

      if (saved?.familySyncPending) {
        alert(
          "Витрату збережено на пристрої, але синхронізація із сімейним гаманцем не вдалася. Запис залишився в черзі."
        );
      }
    }
  }
);

/* =====================================
   DAILY + MONTHLY EXPENSE HISTORY
===================================== */

function renderExpenses() {
  const selected =
    $("expenseMonthFilter").value || monthNow();

  const selectedYear = selected.slice(0, 4);

  const monthItems = state.expenses.filter(item =>
    String(item.date || "").startsWith(selected)
  );

  const todayItems = state.expenses.filter(item =>
    item.date === today()
  );

  const sum = items => items.reduce(
    (total, item) =>
      total + (Number(item.amount) || 0),
    0
  );

  $("expenseToday").textContent =
    uah(sum(todayItems));

  $("expenseMonth").textContent =
    uah(sum(monthItems));

  const yearItems = state.expenses.filter(item =>
    String(item.date || "").startsWith(selectedYear)
  );

  $("expenseYear").textContent =
    uah(sum(yearItems));

  const list = $("expensesList");

  if (!monthItems.length) {
    list.innerHTML =
      '<div class="empty">Немає витрат за обраний місяць</div>';
    return;
  }

  const groups = {};

  monthItems.forEach(item => {
    const date = item.date || "Без дати";

    if (!groups[date]) {
      groups[date] = [];
    }

    groups[date].push(item);
  });

  const dates = Object.keys(groups).sort((a, b) =>
    b.localeCompare(a)
  );

  list.innerHTML = dates.map((date, index) => {
    const items = groups[date];
    const dailyTotal = sum(items);

    const formattedDate = date === "Без дати"
      ? date
      : date.split("-").reverse().join(".");

    return `
      <details class="expense-day"
        ${index === 0 ? "open" : ""}>

        <summary class="expense-day-header">

          <div>
            <strong>
              ${escapeHTML(formattedDate)}
            </strong>

            <small>
              ${items.length} записів
            </small>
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

$("apartmentForm").addEventListener(
  "submit",
  async event => {
    event.preventDefault();
    await storageReady;

    const id = $("apartmentId").value;
    const isNew = !id;

    const item = {
      id: id || uid(),
      category: $("apartmentCategory").value,
      amount: Number($("apartmentAmount").value),
      date: $("apartmentDate").value,
      comment: $("apartmentComment").value.trim(),
      familySyncPending: isNew
    };

    if (
      !item.date ||
      !Number.isFinite(item.amount) ||
      item.amount <= 0
    ) {
      alert("Перевір введені дані.");
      return;
    }

    let previousItem = null;
    let previousIndex = -1;
    const previousFamilySyncQueue = state.familySyncQueue.map(operation => ({
      ...operation,
      payload: operation.payload ? { ...operation.payload } : null
    }));

    if (id) {
      previousIndex = state.apartment.findIndex(row =>
        String(row.id) === id
      );

      if (previousIndex >= 0) {
        previousItem = state.apartment[previousIndex];

        item.familySyncPending =
          previousItem.familySyncPending || false;

        item.familySynced =
          previousItem.familySynced || false;

        state.apartment[previousIndex] = item;

        queueFamilyExpenseOperation("update", item, "apartment");

      } else {
        alert("Запис не знайдено.");
        return;
      }

    } else {
      state.apartment.push(item);
    }

    if (!(await persist())) {
      if (isNew) {
        state.apartment = state.apartment.filter(row =>
          String(row.id) !== String(item.id)
        );
      } else if (previousIndex >= 0) {
        state.apartment[previousIndex] = previousItem;
      }
      state.familySyncQueue = previousFamilySyncQueue;

      renderAll();
      return;
    }

    $("apartmentForm").reset();
    $("apartmentId").value = "";
    $("apartmentDate").value = today();

    await syncPendingFamilyExpenses();

    if (!isNew && state.familySyncQueue.some(operation =>
      operation.sourceLocalId === `apartment:${item.id}`
    )) {
      alert("Зміни збережено на пристрої, але ще не передано до спільного гаманця. Синхронізація повториться автоматично.");
    }

    if (isNew) {
      const saved = state.apartment.find(row =>
        String(row.id) === String(item.id)
      );

      if (saved?.familySyncPending) {
        alert(
          "Запис збережено локально, але передача до сімейного гаманця не вдалася. Він залишився в черзі."
        );
      }
    }
  }
);

/* =====================================
   APARTMENT DISPLAY
===================================== */

function renderApartment() {
  const selected =
    $("apartmentMonth").value || monthNow();

  const list = state.apartment.filter(item =>
    String(item.date || "").startsWith(selected)
  );

  const total = list.reduce(
    (sum, item) =>
      sum + (Number(item.amount) || 0),
    0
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

  const rawDate = String(item.date || "");

  const formattedDate =
    /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
      ? rawDate.split("-").reverse().join(".")
      : (rawDate || "Без дати");

  const secondaryInfo = type === "expense"
    ? [item.category, item.comment]
        .filter(Boolean)
        .join(" · ")
    : item.comment;

  if (type === "expense") {
    return `
      <article class="record-card expense-record">

        <div class="expense-record-line">

          <span class="expense-record-date">
            ${escapeHTML(formattedDate)}
          </span>

          <span class="expense-record-title">
            ${escapeHTML(title || "Без назви")}
          </span>

          <span class="expense-record-amount">
            ${uah(item.amount)}
          </span>

        </div>

        ${secondaryInfo ? `
          <div class="expense-record-details">
            ${escapeHTML(secondaryInfo)}
          </div>
        ` : ""}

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

  return `
    <article class="record-card">

      <div class="record-head">

        <div>
          <div class="record-title">
            ${escapeHTML(title || "")}
          </div>

          <div class="record-meta">
            ${escapeHTML(formattedDate)} ·
            ${escapeHTML(item.category || "")}
          </div>
        </div>

        <div class="record-amount">
          ${uah(item.amount)}
        </div>

      </div>

      ${secondaryInfo
        ? `<div class="record-meta">${escapeHTML(secondaryInfo)}</div>`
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

document.addEventListener(
  "click",
  async event => {
    const button = event.target.closest(
      "[data-record-action]"
    );

    if (!button) return;

    await storageReady;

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

      const previousQueue = state.familySyncQueue.map(operation => ({
        ...operation,
        payload: operation.payload ? { ...operation.payload } : null
      }));
      const previousCollection = collection.slice();
      // Шукаємо видалення за точним source_local_id; якщо запису в гаманці немає,
      // синхронізація завершиться без змін у спільній історії.
      queueFamilyExpenseOperation("delete", item, type);

      if (type === "expense") {
        state.expenses = state.expenses.filter(row =>
          String(row.id) !== id
        );
      } else {
        state.apartment = state.apartment.filter(row =>
          String(row.id) !== id
        );
      }

      if (!(await persist())) {
        if (type === "expense") {
          state.expenses = previousCollection;
        } else {
          state.apartment = previousCollection;
        }
        state.familySyncQueue = previousQueue;
        renderAll();
        return;
      }

      await syncPendingFamilyExpenses();

      if (state.familySyncQueue.some(operation =>
        operation.sourceLocalId === `${type}:${item.id}`
      )) {
        alert("Запис видалено на пристрої, але видалення зі спільного гаманця ще очікує синхронізації.");
      }
      return;
    }

    if (type === "expense") {
      $("expenseId").value = item.id;
      $("expenseTitle").value = item.title || "";
      $("expenseCategory").value =
        item.category || "Інше";
      $("expenseAmount").value = item.amount;
      $("expenseDate").value = item.date;
      $("expenseComment").value =
        item.comment || "";

      document
        .querySelector('[data-tab="expenses"]')
        .click();

      $("expenseTitle").focus();

    } else {
      $("apartmentId").value = item.id;
      $("apartmentCategory").value =
        item.category || "Квартира";
      $("apartmentAmount").value = item.amount;
      $("apartmentDate").value = item.date;
      $("apartmentComment").value =
        item.comment || "";

      document
        .querySelector('[data-tab="apartment"]')
        .click();

      $("apartmentAmount").focus();
    }
  }
);

/* =====================================
   FILTERS
===================================== */

$("expenseMonthFilter").addEventListener(
  "change",
  () => {
    renderExpenses();
  }
);

$("apartmentMonth").addEventListener(
  "change",
  () => {
    renderApartment();
  }
);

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

    if (
      !Number.isFinite(newRate) ||
      newRate <= 0
    ) {
      throw new Error("Invalid rate");
    }

    rate = newRate;

    try {
      localStorage.setItem(
        RATE_KEY,
        String(rate)
      );
    } catch (storageError) {
      console.warn(
        "Не вдалося зберегти курс:",
        storageError
      );
    }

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
        console.error(
          "Service Worker error:",
          error
        );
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

window.addEventListener("online", () => {
  syncPendingFamilyExpenses();
});

async function startApplication() {
  await storageReady;

  renderAll();

  updateRate();

  syncPendingFamilyExpenses();
}


async function clearPersonalHistoryOnce() {
  await storageReady;

  // Прибираємо одноразовий параметр з адреси.
  const url = new URL(window.location.href);
  url.searchParams.delete("clearPersonalHistory");

  window.history.replaceState(
    null,
    "",
    url.pathname + url.search + url.hash
  );

  if (!confirm(
    "Очистити всі особисті витрати, витрати на дім та історію операцій? Баланси й цілі залишаться."
  )) {
    startApplication();
    return;
  }

  // Резервні посилання для відновлення у разі помилки.
  const backup = {
    expenses: state.expenses,
    apartment: state.apartment,
    history: state.history,
    familySyncQueue: state.familySyncQueue
  };

  // Очищаємо тільки історичні записи.
  state.expenses = [];
  state.apartment = [];
  state.history = [];
  state.familySyncQueue = [];

  const saved = await persist();

  if (!saved) {
    state.expenses = backup.expenses;
    state.apartment = backup.apartment;
    state.history = backup.history;
    state.familySyncQueue = backup.familySyncQueue;

    renderAll();

    alert("Не вдалося очистити історію. Дані відновлено.");
    return;
  }

  // Видаляємо лише застарілу резервну копію,
  // якщо основне сховище — IndexedDB.
  if (storageMode === "indexedDB") {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
      console.warn("Не вдалося очистити резервну копію:", error);
    }
  }

  updateRate();

  alert("Особисті історії успішно очищено!");
}

if (
  new URLSearchParams(window.location.search)
    .get("clearPersonalHistory") === "1"
) {
  clearPersonalHistoryOnce();
} else {
  startApplication();
}
