
"use strict";

const client = window.supabaseClient;

const $ = (id) => document.getElementById(id);

let currentUser = null;
let currentWallet = null;
let currentProfile = null;

function showMessage(text, error = false) {
  const box = $("message");
  box.textContent = text;
  box.className = "message show" + (error ? " error" : "");
  box.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function clearMessage() {
  $("message").textContent = "";
  $("message").className = "message";
}

function setBusy(button, busy, busyText = "ЗАЧЕКАЙ...") {
  if (!button) return;
  if (busy) {
    button.dataset.oldText = button.textContent;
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
  const number = Number(value || 0);
  return new Intl.NumberFormat("uk-UA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(number) + (currency === "USD" ? " $" : " ₴");
}

function showLogin() {
  $("loginForm").classList.remove("hidden");
  $("registerForm").classList.add("hidden");
  $("loginTab").classList.add("active");
  $("registerTab").classList.remove("active");
  clearMessage();
}

function showRegister() {
  $("registerForm").classList.remove("hidden");
  $("loginForm").classList.add("hidden");
  $("registerTab").classList.add("active");
  $("loginTab").classList.remove("active");
  clearMessage();
}

function showAccount() {
  $("authPanel").classList.add("hidden");
  $("accountPanel").classList.remove("hidden");
  $("userEmail").textContent = currentUser.email || "";
  $("profileEmail").value = currentUser.email || "";
  $("userIdShort").textContent = currentUser.id.slice(0, 8) + "…";

  const created = currentUser.created_at
    ? new Date(currentUser.created_at).toLocaleDateString("uk-UA")
    : "—";
  $("createdDate").textContent = created;
}

function showAuth() {
  currentUser = null;
  currentWallet = null;
  currentProfile = null;
  $("accountPanel").classList.add("hidden");
  $("authPanel").classList.remove("hidden");
  $("walletPanel").classList.add("hidden");
  $("noWalletPanel").classList.remove("hidden");
  showLogin();
}

function openPage(pageId) {
  document.querySelectorAll(".account-tab").forEach((button) => {
    button.classList.toggle("active", button.dataset.page === pageId);
  });

  document.querySelectorAll(".page").forEach((page) => {
    page.classList.toggle("active", page.id === pageId);
  });
}

async function loadProfile() {
  const { data, error } = await client
    .from("profiles")
    .select("id, display_name, created_at")
    .eq("id", currentUser.id)
    .maybeSingle();

  if (error) throw error;

  if (!data) {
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
  } else {
    currentProfile = data;
  }

  const name = currentProfile.display_name || "Мій кабінет";
  $("welcomeName").textContent = name;
  $("profileName").value = currentProfile.display_name || "";
}

async function saveProfile() {
  const name = $("profileName").value.trim();

  if (!name) {
    showMessage("Введи ім'я користувача.", true);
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

    currentProfile = data;
    $("welcomeName").textContent = name;

    await client.auth.updateUser({
      data: { display_name: name }
    });

    showMessage("Профіль успішно збережено.");
  } catch (error) {
    showMessage("Не вдалося зберегти профіль: " + error.message, true);
  } finally {
    setBusy(button, false);
  }
}

async function loadWallet() {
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

  if (!memberships || memberships.length === 0) {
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

  $("walletName").textContent = currentWallet.name;
  $("noWalletPanel").classList.add("hidden");
  $("walletPanel").classList.remove("hidden");

  await Promise.all([
    loadWalletBalances(),
    loadWalletMembers(),
    loadTransactions()
  ]);
}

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
    box.innerHTML = '<div class="empty-state">Учасників поки немає</div>';
    return;
  }

  const ids = members.map((item) => item.user_id);

  const { data: profiles, error: profilesError } = await client
    .from("profiles")
    .select("id, display_name")
    .in("id", ids);

  if (profilesError) throw profilesError;

  const profileMap = new Map(
    (profiles || []).map((profile) => [profile.id, profile.display_name])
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
    box.innerHTML = '<div class="empty-state">Операцій поки немає</div>';
    return;
  }

  const ids = [...new Set(data.map((item) => item.actor_id).filter(Boolean))];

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
    profiles.map((profile) => [profile.id, profile.display_name])
  );

  data.forEach((transaction) => {
    const row = document.createElement("div");
    row.className = "transaction-item";

    const left = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent =
      transaction.type === "deposit" ? "Поповнення" : "Зняття";

    const small = document.createElement("small");
    const date = new Date(transaction.created_at).toLocaleString("uk-UA");
    const author =
      profileMap.get(transaction.actor_id) ||
      (transaction.actor_id === currentUser.id ? "Я" : "Учасник");

    small.textContent =
      author + " · " + date +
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

async function createWallet() {
  const name = $("newWalletName").value.trim();

  if (!name) {
    showMessage("Введи назву спільного гаманця.", true);
    return;
  }

  const button = $("createWalletButton");
  setBusy(button, true);

  try {
    const { data, error } = await client.rpc("create_shared_wallet", {
      wallet_name: name
    });

    if (error) throw error;

    await loadWallet();
    if (!currentWallet) {
      throw new Error("Гаманець створено, але не вдалося завантажити його. Перевір членство в базі.");
    }

    showMessage("Спільний гаманець створено.");
  } catch (error) {
    showMessage("Помилка створення гаманця: " + error.message, true);
  } finally {
    setBusy(button, false);
  }
}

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
    showMessage("Спочатку створи або відкрий спільний гаманець.", true);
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
      throw new Error(
        "Запрошення створене, але формат відповіді RPC невідомий. Перевір результат функції create_wallet_invite у Supabase."
      );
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
      qr.textContent = "QR-код недоступний. Скопіюй посилання.";
    }

    showMessage("Запрошення створено. Воно має діяти 24 години.");
  } catch (error) {
    showMessage("Не вдалося створити запрошення: " + error.message, true);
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
    const { data, error } = await client.rpc("accept_wallet_invite", {
      invite_token: token
    });

    if (error) throw error;

    await loadWallet();

    if (!currentWallet) {
      throw new Error("Запрошення прийняте, але гаманець не з'явився у списку. Перевір членство та політики доступу.");
    }

    $("inviteCode").value = "";
    showMessage("Ти успішно приєднався до спільного гаманця.");
    openPage("walletPage");
  } catch (error) {
    showMessage("Не вдалося приєднатися: " + error.message, true);
  } finally {
    setBusy(button, false);
  }
}

async function saveTransaction() {
  if (!currentWallet) {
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
    showMessage("Не вдалося зберегти операцію: " + error.message, true);
  } finally {
    setBusy(button, false);
  }
}

async function changePassword() {
  const password = $("newPassword").value;
  const confirm = $("confirmPassword").value;

  if (password.length < 8) {
    showMessage("Новий пароль має містити щонайменше 8 символів.", true);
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
    showMessage("Не вдалося змінити пароль: " + error.message, true);
  } finally {
    setBusy(button, false);
  }
}

async function copyInvite() {
  const link = $("inviteLink").value;
  if (!link) return;

  try {
    await navigator.clipboard.writeText(link);
    showMessage("Посилання скопійовано.");
  } catch {
    $("inviteLink").focus();
    $("inviteLink").select();
    showMessage("Виділив посилання. Скопіюй його вручну.");
  }
}

async function initializeAccount(user) {
  currentUser = user;
  showAccount();

  try {
    await loadProfile();
    await loadWallet();

    const invite = new URLSearchParams(window.location.search).get("invite");
    if (invite && !currentWallet) {
      $("inviteCode").value = invite;
      openPage("walletPage");
      showMessage("Знайдено запрошення. Натисни «Приєднатися до гаманця».");
    }
  } catch (error) {
    showMessage("Помилка завантаження кабінету: " + error.message, true);
  }
}

// ПЕРЕМИКАННЯ АВТОРИЗАЦІЇ

$("loginTab").addEventListener("click", showLogin);
$("registerTab").addEventListener("click", showRegister);

document.querySelectorAll(".account-tab").forEach((button) => {
  button.addEventListener("click", () => openPage(button.dataset.page));
});

// ВХІД

$("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  clearMessage();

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

// РЕЄСТРАЦІЯ

$("registerForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  clearMessage();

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
      showMessage("Реєстрацію створено. Перевір пошту та підтвердь адресу, після цього увійди.");
      showLogin();
    }

    $("registerForm").reset();
  } catch (error) {
    showMessage("Помилка реєстрації: " + error.message, true);
  } finally {
    setBusy(button, false);
  }
});

// КНОПКИ КАБІНЕТУ

$("saveProfileButton").addEventListener("click", saveProfile);
$("createWalletButton").addEventListener("click", createWallet);
$("joinWalletButton").addEventListener("click", () => joinWallet($("inviteCode").value));
$("createInviteButton").addEventListener("click", createInvite);
$("copyInviteButton").addEventListener("click", copyInvite);
$("saveTransactionButton").addEventListener("click", saveTransaction);
$("changePasswordButton").addEventListener("click", changePassword);

$("refreshWalletButton").addEventListener("click", async () => {
  try {
    await loadWallet();
    showMessage("Дані оновлено.");
  } catch (error) {
    showMessage("Помилка оновлення: " + error.message, true);
  }
});

// ВИХІД

$("logoutButton").addEventListener("click", async () => {
  try {
    const { error } = await client.auth.signOut();
    if (error) throw error;
    showAuth();
    showMessage("Вихід виконано.");
  } catch (error) {
    showMessage("Помилка виходу: " + error.message, true);
  }
});

// ПОЧАТКОВА ПЕРЕВІРКА

async function initAuth() {
  if (!client) {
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
    showMessage("Помилка авторизації: " + error.message, true);
  }
}

client.auth.onAuthStateChange((event, session) => {
  if (event === "SIGNED_OUT") {
    showAuth();
  }
});

initAuth();
