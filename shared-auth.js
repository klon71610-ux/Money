
const client = window.supabaseClient;

const authPanel = document.getElementById("authPanel");
const accountPanel = document.getElementById("accountPanel");

const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");

const loginTab = document.getElementById("loginTab");
const registerTab = document.getElementById("registerTab");

const message = document.getElementById("message");

function showMessage(text, error = false) {
  message.textContent = text;
  message.className = error
    ? "message error"
    : "message";
  message.style.display = "block";
}

function clearMessage() {
  message.textContent = "";
  message.style.display = "none";
}

function showLogin() {
  loginForm.classList.remove("hidden");
  registerForm.classList.add("hidden");

  loginTab.classList.add("active");
  registerTab.classList.remove("active");

  clearMessage();
}

function showRegister() {
  registerForm.classList.remove("hidden");
  loginForm.classList.add("hidden");

  registerTab.classList.add("active");
  loginTab.classList.remove("active");

  clearMessage();
}

function showAccount(user) {
  authPanel.classList.add("hidden");
  accountPanel.classList.remove("hidden");

  document.getElementById("userEmail").textContent =
    user.email || "Користувач";
}

function showAuth() {
  accountPanel.classList.add("hidden");
  authPanel.classList.remove("hidden");
  showLogin();
}

// Перемикання форм
loginTab.addEventListener("click", showLogin);
registerTab.addEventListener("click", showRegister);

// Вхід
loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearMessage();

  const email = document.getElementById("loginEmail").value.trim();
  const password = document.getElementById("loginPassword").value;

  try {
    const { data, error } =
      await client.auth.signInWithPassword({
        email,
        password
      });

    if (error) throw error;

    showAccount(data.user);
    showMessage("Вхід успішний.");
  } catch (error) {
    showMessage(error.message, true);
  }
});

// Реєстрація
registerForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearMessage();

  const name = document.getElementById("registerName").value.trim();
  const email = document.getElementById("registerEmail").value.trim();
  const password = document.getElementById("registerPassword").value;

  try {
    const { data, error } =
      await client.auth.signUp({
        email,
        password,
        options: {
          data: {
            display_name: name
          }
        }
      });

    if (error) throw error;

    if (data.session) {
      showAccount(data.user);
      showMessage("Обліковий запис створено.");
    } else {
      showMessage(
        "Реєстрація успішна. Перевір пошту та підтвердь адресу, щоб увійти."
      );
    }

    registerForm.reset();

  } catch (error) {
    showMessage(error.message, true);
  }
});

// Вихід
document.getElementById("logoutButton")
  .addEventListener("click", async () => {
    const { error } = await client.auth.signOut();

    if (error) {
      showMessage(error.message, true);
      return;
    }

    showAuth();
  });

// Перевірка поточної сесії
async function initAuth() {
  const { data, error } = await client.auth.getSession();

  if (error) {
    showMessage(error.message, true);
    return;
  }

  if (data.session) {
    showAccount(data.session.user);
  } else {
    showAuth();
  }
}

client.auth.onAuthStateChange((event, session) => {
  if (event === "SIGNED_IN" && session) {
    showAccount(session.user);
  }

  if (event === "SIGNED_OUT") {
    showAuth();
  }
});

initAuth();
