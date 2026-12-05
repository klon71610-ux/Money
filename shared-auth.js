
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

const FAMILY_PHOTOS_BUCKET = "family-photos";
const FAMILY_PHOTO_URL_TTL = 60 * 60;
const MAX_PROFILE_PHOTO_SIZE = 5 * 1024 * 1024;

let selectedProfileAvatar = null;
let profileAvatarPreviewUrl = null;
let familyTreeRequestId = 0;

/* =========================================
   ТЕМИ ОФОРМЛЕННЯ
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
   ВКЛАДКИ СПІЛЬНОГО ГАМАНЦЯ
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
  }).format(Number(value || 0)) + (currency === "USD" ? " $" : " ₴");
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
    const active = tab.dataset.page === pageId;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });

  document.querySelectorAll(".page").forEach((page) => {
    page.classList.toggle("active", page.id === pageId);
  });

  clearMessage();

  if (pageId === "familyTreePage" && currentWallet) {
    loadFamilyTree();
  }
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
  selectedProfileAvatar = null;

  if (profileAvatarPreviewUrl) {
    URL.revokeObjectURL(profileAvatarPreviewUrl);
    profileAvatarPreviewUrl = null;
  }

  if ($("profileAvatarInput")) {
    $("profileAvatarInput").value = "";
  }

  if ($("uploadProfileAvatarButton")) {
    $("uploadProfileAvatarButton").disabled = true;
  }

  setProfileAvatarPreview(null);
  clearFamilyTree();

  $("accountPanel")?.classList.add("hidden");
  $("authPanel")?.classList.remove("hidden");

  $("walletPanel")?.classList.add("hidden");
  $("noWalletPanel")?.classList.remove("hidden");

  $("profileSummary")?.classList.add("hidden");
  $("profileEditForm")?.classList.remove("hidden");

  showLogin();
}

/* =========================================
   ФОТО ПРОФІЛЮ
   ========================================= */

function showProfileAvatarMessage(message, error = false) {
  const box = $("profileAvatarMessage");
  if (!box) return;

  box.textContent = message;
  box.classList.toggle("error", error);
}

function setProfileAvatarPreview(url) {
  const image = $("profileAvatarPreview");
  const placeholder = $("profileAvatarPlaceholder");

  if (image) {
    if (url) {
      image.src = url;
      image.hidden = false;
    } else {
      image.removeAttribute("src");
      image.hidden = true;
    }
  }

  if (placeholder) {
    placeholder.hidden = Boolean(url);
  }
}

async function loadProfileAvatar() {
  if (!currentProfile?.avatar_path) {
    setProfileAvatarPreview(null);
    return;
  }

  try {
    const { data, error } = await client.storage
      .from(FAMILY_PHOTOS_BUCKET)
      .createSignedUrl(
        currentProfile.avatar_path,
        FAMILY_PHOTO_URL_TTL
      );

    if (error) throw error;

    setProfileAvatarPreview(data?.signedUrl || null);
  } catch (error) {
    console.warn("Не вдалося завантажити фото профілю:", error);
    setProfileAvatarPreview(null);
  }
}

function selectProfileAvatar(event) {
  const file = event.target.files?.[0];

  if (!file) return;

  const allowedTypes = [
    "image/jpeg",
    "image/png",
    "image/webp"
  ];

  if (!allowedTypes.includes(file.type)) {
    showProfileAvatarMessage(
      "Дозволені формати: JPG, PNG або WEBP.",
      true
    );

    event.target.value = "";
    return;
  }

  if (file.size > MAX_PROFILE_PHOTO_SIZE) {
    showProfileAvatarMessage(
      "Фото має бути не більше 5 МБ.",
      true
    );

    event.target.value = "";
    return;
  }

  selectedProfileAvatar = file;

  if (profileAvatarPreviewUrl) {
    URL.revokeObjectURL(profileAvatarPreviewUrl);
  }

  profileAvatarPreviewUrl = URL.createObjectURL(file);
  setProfileAvatarPreview(profileAvatarPreviewUrl);

  const uploadButton = $("uploadProfileAvatarButton");

  if (uploadButton) {
    uploadButton.disabled = false;
  }

  showProfileAvatarMessage("Фото готове до завантаження.");
}

async function uploadProfileAvatar() {
  if (!currentUser) {
    showProfileAvatarMessage("Спочатку увійди в акаунт.", true);
    return;
  }

  if (!selectedProfileAvatar) {
    showProfileAvatarMessage("Спочатку вибери фотографію.", true);
    return;
  }

  const button = $("uploadProfileAvatarButton");
  setBusy(button, true, "ЗАВАНТАЖЕННЯ...");

  const file = selectedProfileAvatar;

  const extensionMap = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp"
  };

  const extension = extensionMap[file.type];

  if (!extension) {
    showProfileAvatarMessage("Непідтримуваний формат фото.", true);
    setBusy(button, false);
    return;
  }

  const newPath =
    `${currentUser.id}/avatar-${crypto.randomUUID()}.${extension}`;

  const oldPath = currentProfile?.avatar_path || null;

  try {
    const { error: uploadError } = await client.storage
      .from(FAMILY_PHOTOS_BUCKET)
      .upload(newPath, file, {
        contentType: file.type,
        cacheControl: "3600",
        upsert: false
      });

    if (uploadError) throw uploadError;

    const { data, error: updateError } = await client
      .from("profiles")
      .update({
        avatar_path: newPath,
        updated_at: new Date().toISOString()
      })
      .eq("id", currentUser.id)
      .select("id, display_name, created_at, avatar_path")
      .single();

    if (updateError) {
      await client.storage
        .from(FAMILY_PHOTOS_BUCKET)
        .remove([newPath]);

      throw updateError;
    }

    currentProfile = data;
    selectedProfileAvatar = null;

    if (profileAvatarPreviewUrl) {
      URL.revokeObjectURL(profileAvatarPreviewUrl);
      profileAvatarPreviewUrl = null;
    }

    if ($("profileAvatarInput")) {
      $("profileAvatarInput").value = "";
    }

    if ($("uploadProfileAvatarButton")) {
      $("uploadProfileAvatarButton").disabled = true;
    }

    await loadProfileAvatar();

    if (currentWallet) {
      await loadFamilyTree();
    }

    if (oldPath && oldPath !== newPath) {
      const { error: removeError } = await client.storage
        .from(FAMILY_PHOTOS_BUCKET)
        .remove([oldPath]);

      if (removeError) {
        console.warn("Старе фото не видалено:", removeError);
      }
    }

    showProfileAvatarMessage("Фотографію успішно оновлено.");

  } catch (error) {
    console.error("Помилка завантаження фото:", error);

    showProfileAvatarMessage(
      "Не вдалося завантажити фото: " + error.message,
      true
    );
  } finally {
    setBusy(button, false);
  }
}

/* =========================================
   ПРОФІЛЬ — ВІДОБРАЖЕННЯ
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

  if ($("profileName")) {
    $("profileName").value = name;
  }

  if ($("profileEmail")) {
    $("profileEmail").value = email;
  }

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
    .select("id, display_name, created_at, avatar_path")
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
      .select("id, display_name, created_at, avatar_path")
      .single();

    if (insertError) throw insertError;
    currentProfile = inserted;
  }

  if ($("welcomeName")) {
    $("welcomeName").textContent =
      currentProfile.display_name || "Мій кабінет";
  }

  showProfileSummary();
  await loadProfileAvatar();
}

/* =========================================
   ПРОФІЛЬ — ЗБЕРЕЖЕННЯ
   ========================================= */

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
      .select("id, display_name, created_at, avatar_path")
      .single();

    if (error) throw error;

    const { error: authError } = await client.auth.updateUser({
      data: { display_name: name }
    });

    if (authError) throw authError;

    currentProfile = {
      ...data,
      avatar_path: data.avatar_path || null
    };

    if ($("welcomeName")) {
      $("welcomeName").textContent = name;
    }

    showProfileSummary();

    if (currentWallet) {
      await loadFamilyTree();
    }

    showMessage("Профіль успішно збережено.");

  } catch (error) {
    showMessage("Помилка збереження профілю: " + error.message, true);
  } finally {
    setBusy(button, false);
  }
}

/* =========================================
   СІМЕЙНЕ ДЕРЕВО — ДОПОМІЖНІ ФУНКЦІЇ
   ========================================= */

function clearFamilyTree(message = "Сімейне дерево поки недоступне.") {
  const membersBox = $("familyTreeMembers");
  const ownerBox = $("familyTreeOwner");
  const messageBox = $("familyTreeMessage");

  if (membersBox) membersBox.replaceChildren();
  if (ownerBox) ownerBox.replaceChildren();

  if (messageBox) {
    messageBox.textContent = message;
    messageBox.classList.remove("hidden");
  }
}

function getInitials(name) {
  const value = String(name || "Учасник").trim();

  if (!value) return "У";

  const parts = value.split(/\s+/).filter(Boolean);

  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  return value.slice(0, 2).toUpperCase();
}

function createFamilyPerson(profile, isOwner = false) {
  const person = document.createElement("div");

  person.className = isOwner
    ? "family-tree-person family-tree-owner-person"
    : "family-tree-person";

  person.setAttribute("title", profile.display_name || "Учасник");

  const avatar = document.createElement("div");
  avatar.className = "family-tree-avatar";

  if (profile.signedAvatarUrl) {
    const image = document.createElement("img");

    image.src = profile.signedAvatarUrl;
    image.alt = profile.display_name || "Фото учасника";
    image.loading = "lazy";
    image.referrerPolicy = "no-referrer";

    image.onerror = () => {
      image.remove();
      avatar.textContent = getInitials(profile.display_name);
      avatar.classList.add("has-initials");
    };

    avatar.append(image);
  } else {
    avatar.textContent = getInitials(profile.display_name);
    avatar.classList.add("has-initials");
  }

  const name = document.createElement("span");
  name.className = "family-tree-person-name";
  name.textContent = profile.display_name || "Учасник";

  person.append(avatar, name);

  return person;
}

async function getFamilyTreeProfiles(walletId) {
  const { data: members, error: membersError } = await client
    .from("wallet_members")
    .select("user_id, joined_at")
    .eq("wallet_id", walletId)
    .is("left_at", null)
    .order("joined_at", { ascending: true });

  if (membersError) throw membersError;

  const memberIds = [...new Set(
    (members || []).map((member) => member.user_id).filter(Boolean)
  )];

  if (!memberIds.length) return [];

  const { data: profiles, error: profilesError } = await client
    .from("profiles")
    .select("id, display_name, avatar_path")
    .in("id", memberIds);

  if (profilesError) throw profilesError;

  const profileMap = new Map(
    (profiles || []).map((profile) => [profile.id, profile])
  );

  return memberIds.map((id) => {
    const profile = profileMap.get(id);

    return {
      id,
      display_name:
        profile?.display_name ||
        (id === currentUser?.id ? "Я" : "Учасник"),
      avatar_path: profile?.avatar_path || null,
      joined_at: members.find((member) => member.user_id === id)?.joined_at
    };
  });
}

async function addFamilySignedUrls(profiles) {
  return Promise.all(profiles.map(async (profile) => {
    if (!profile.avatar_path) {
      return { ...profile, signedAvatarUrl: null };
    }

    try {
      const { data, error } = await client.storage
        .from(FAMILY_PHOTOS_BUCKET)
        .createSignedUrl(profile.avatar_path, FAMILY_PHOTO_URL_TTL);

      if (error) throw error;

      return {
        ...profile,
        signedAvatarUrl: data?.signedUrl || null
      };
    } catch (error) {
      console.warn(
        "Не вдалося завантажити фото учасника:",
        profile.id,
        error.message
      );

      return { ...profile, signedAvatarUrl: null };
    }
  }));
}

/* =========================================
   СІМЕЙНЕ ДЕРЕВО — РЕНДЕРИНГ
   ========================================= */

async function loadFamilyTree() {
  if (!currentUser || !currentWallet) {
    clearFamilyTree("Спочатку створи або відкрий спільний гаманець.");
    return;
  }

  const membersBox = $("familyTreeMembers");
  const ownerBox = $("familyTreeOwner");
  const messageBox = $("familyTreeMessage");

  if (!membersBox || !ownerBox) return;

  const requestId = ++familyTreeRequestId;
  const walletId = currentWallet.id;

  if (messageBox) {
    messageBox.textContent = "Завантаження сімейного дерева...";
    messageBox.classList.remove("hidden");
  }

  membersBox.replaceChildren();
  ownerBox.replaceChildren();

  try {
    const profiles = await getFamilyTreeProfiles(walletId);

    if (
      requestId !== familyTreeRequestId ||
      !currentWallet ||
      currentWallet.id !== walletId
    ) {
      return;
    }

    if (!profiles.length) {
      clearFamilyTree("У гаманці поки немає активних учасників.");
      return;
    }

    const profilesWithUrls = await addFamilySignedUrls(profiles);

    if (
      requestId !== familyTreeRequestId ||
      !currentWallet ||
      currentWallet.id !== walletId
    ) {
      return;
    }

    const ownerId = currentWallet.created_by;

    const owner =
      profilesWithUrls.find((profile) => profile.id === ownerId) ||
      profilesWithUrls.find((profile) => profile.id === currentUser.id);

    const otherMembers = profilesWithUrls.filter(
      (profile) => profile.id !== owner?.id
    );

    if (owner) {
      const ownerPerson = createFamilyPerson(owner, true);
      ownerBox.append(ownerPerson);
    }

    membersBox.replaceChildren();

    const positions = [
      { left: 50, top: 15 },
      { left: 25, top: 28 },
      { left: 75, top: 28 },
      { left: 12, top: 48 },
      { left: 38, top: 45 },
      { left: 62, top: 45 },
      { left: 88, top: 48 },
      { left: 25, top: 66 },
      { left: 75, top: 66 },
      { left: 50, top: 78 },
      { left: 8, top: 75 },
      { left: 92, top: 75 }
    ];

    otherMembers.forEach((profile, index) => {
      const person = createFamilyPerson(profile, false);
      const position = positions[index % positions.length];
      const extraRow = Math.floor(index / positions.length);

      person.style.left = position.left + "%";
      person.style.top = Math.min(
        position.top + extraRow * 7,
        88
      ) + "%";

      membersBox.append(person);
    });

    if (messageBox) {
      messageBox.textContent = profilesWithUrls.length === 1
        ? "Ти — перший учасник сімейного дерева."
        : "Учасників сімейного дерева: " + profilesWithUrls.length;

      messageBox.classList.remove("hidden");
    }

  } catch (error) {
    console.error("Помилка сімейного дерева:", error);

    clearFamilyTree(
      "Не вдалося завантажити сімейне дерево. Перевір доступ до профілів і сховища фотографій."
    );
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
  clearFamilyTree("Спочатку створи або відкрий спільний гаманець.");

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

  await loadFamilyTree();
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

  if ($("balanceUAH")) {
    $("balanceUAH").textContent = formatMoney(uah, "UAH");
  }

  if ($("balanceUSD")) {
    $("balanceUSD").textContent = formatMoney(usd, "USD");
  }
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
    (profiles || []).map((item) => [item.id, item.display_name])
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

  const profileMap = new Map(
    profiles.map((item) => [item.id, item.display_name])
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
   СПІЛЬНІ ВИТРАТИ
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
    .select("user_id")
    .eq("wallet_id", currentWallet.id)
    .is("left_at", null);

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

  const profileMap = new Map(
    profiles.map((profile) => [
      profile.id,
      profile.display_name || "Учасник"
    ])
  );

  const payerSelect = $("sharedExpensePayer");

  if (payerSelect) {
    const previous = payerSelect.value;
    payerSelect.replaceChildren();

    (members || []).forEach((member) => {
      const option = document.createElement("option");
      option.value = member.user_id;

      option.textContent = member.user_id === currentUser?.id
        ? (profileMap.get(member.user_id) || "Я") + " (я)"
        : profileMap.get(member.user_id) || "Учасник";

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
  if (userId === currentUser?.id) {
    return (profileMap.get(userId) || "Я") + " (я)";
  }

  return profileMap.get(userId) || "Учасник";
}

function addExpenseText(parent, tag, className, textValue) {
  const node = document.createElement(tag);

  if (className) node.className = className;

  node.textContent = textValue;
  parent.append(node);

  return node;
}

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
    const total = rows.reduce((sum, item) => sum + Number(item.amount), 0);
    const share = total / members.length;

    const section = document.createElement("section");
    section.className = "settlement-currency";

    addExpenseText(
      section,
      "strong",
      "",
      currency === "UAH" ? "Гривня (UAH)" : "Долар (USD)"
    );

    addExpenseText(section, "p", "", "Загалом: " + formatMoney(total, currency));
    addExpenseText(section, "p", "", "Частка кожного: " + formatMoney(share, currency));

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
          "; баланс внеску: " + (difference >= 0 ? "+" : "−") +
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

async function loadSharedExpenses() {
  if (!currentWallet) return;

  const list = $("sharedExpensesList");
  if (!list) return;

  list.textContent = "Завантаження витрат...";

  const { data, error } = await client
    .from("shared_expenses")
    .select("id, created_by, paid_by, title, category, amount, currency, expense_date, note, created_at")
    .eq("wallet_id", currentWallet.id)
    .order("expense_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(300);

  if (error) throw error;

  const expenses = data || [];
  const { members, profileMap } = await getExpenseMembers();

  const totalUAH = expenses
    .filter((item) => item.currency === "UAH")
    .reduce((sum, item) => sum + Number(item.amount), 0);

  const totalUSD = expenses
    .filter((item) => item.currency === "USD")
    .reduce((sum, item) => sum + Number(item.amount), 0);

  if ($("expensesTotalUAH")) {
    $("expensesTotalUAH").textContent = formatMoney(totalUAH, "UAH");
  }

  if ($("expensesTotalUSD")) {
    $("expensesTotalUSD").textContent = formatMoney(totalUSD, "USD");
  }

  renderExpenseSettlement(expenses, members, profileMap);
  list.replaceChildren();

  if (!expenses.length) {
    addExpenseText(
      list,
      "div",
      "empty-state",
      "Витрат поки немає. Додай першу спільну витрату."
    );
    return;
  }

  expenses.forEach((expense) => {
    const row = document.createElement("article");
    row.className = "shared-expense-item";

    const details = document.createElement("div");
    details.className = "shared-expense-details";

    addExpenseText(details, "strong", "", expense.title);

    addExpenseText(
      details,
      "small",
      "",
      expense.category +
        " · оплатив(ла): " + expenseName(expense.paid_by, profileMap) +
        " · " +
        new Date(expense.expense_date + "T00:00:00").toLocaleDateString("uk-UA")
    );

    if (expense.note) {
      addExpenseText(details, "small", "expense-note", expense.note);
    }

    addExpenseText(
      row,
      "strong",
      "shared-expense-amount",
      formatMoney(expense.amount, expense.currency)
    );

    row.prepend(details);
    list.append(row);
  });
}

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

  if (!title || !paidBy || !expenseDate || !Number.isFinite(amount) || amount <= 0) {
    showMessage("Перевір назву, платника, дату та суму витрати.", true);
    return;
  }

  const button = $("sharedExpenseForm").querySelector('button[type="submit"]');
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
    showMessage("Не вдалося зберегти витрату: " + error.message, true);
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
    const { error } = await client.auth.updateUser({ password });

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
   ЗАВАНТАЖЕННЯ КАБІНЕТУ
   ========================================= */

async function initializeAccount(user) {
  if (!user) return;

  currentUser = user;
  showAccount();

  try {
    await loadProfile();
    await loadWallet();

    const invite = new URLSearchParams(window.location.search).get("invite");

    if (invite && !currentWallet) {
      $("inviteCode").value = invite;
      openPage("walletPage");

      showMessage(
        "Знайдено запрошення. Натисни «Приєднатися до гаманця»."
      );
    }

    accountInitialized = true;

  } catch (error) {
    showMessage("Помилка завантаження кабінету: " + error.message, true);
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
      showMessage("Помилка реєстрації: " + error.message, true);
    } finally {
      setBusy(button, false);
    }
  });

  $("saveProfileButton")?.addEventListener("click", saveProfile);

  $("chooseProfileAvatarButton")?.addEventListener("click", () => {
    $("profileAvatarInput")?.click();
  });

  $("profileAvatarInput")?.addEventListener(
    "change",
    selectProfileAvatar
  );

  $("uploadProfileAvatarButton")?.addEventListener(
    "click",
    uploadProfileAvatar
  );

  $("createWalletButton")?.addEventListener("click", createWallet);

  $("joinWalletButton")?.addEventListener("click", () => {
    joinWallet($("inviteCode").value);
  });

  $("createInviteButton")?.addEventListener("click", createInvite);
  $("copyInviteButton")?.addEventListener("click", copyInvite);
  $("saveTransactionButton")?.addEventListener("click", saveTransaction);
  $("sharedExpenseForm")?.addEventListener("submit", saveSharedExpense);

  if ($("sharedExpenseDate")) {
    $("sharedExpenseDate").value = expenseLocalDate();
  }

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

/* =========================================
   ПОВЕРНЕННЯ НА ГОЛОВНУ
   ========================================= */

const backHomeButton = $("backHomeButton");

if (backHomeButton) {
  backHomeButton.addEventListener("click", function () {
    window.location.replace(
      new URL("./index.html", window.location.href).href
    );
  });
}

/* =========================================
   ЗАПУСК
   ========================================= */

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", startApp, {
    once: true
  });
} else {
  startApp();
}
