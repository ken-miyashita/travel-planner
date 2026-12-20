import { loadSession, loadSettings, signIn, signOut } from "./auth.js";

const form = document.querySelector<HTMLFormElement>("#login-form")!;
const loggedIn = document.querySelector<HTMLElement>("#logged-in")!;
const message = document.querySelector<HTMLElement>("#message")!;

async function render() {
  const [settings, session] = await Promise.all([loadSettings(), loadSession()]);
  if (settings && session) {
    loggedIn.hidden = false;
    form.hidden = true;
    document.querySelector("#who")!.textContent = session.email;
    document.querySelector("#app")!.textContent = settings.appUrl;
  } else {
    loggedIn.hidden = true;
    form.hidden = false;
    if (settings) (form.elements.namedItem("appUrl") as HTMLInputElement).value = settings.appUrl;
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = new FormData(form);
  message.textContent = "ログインしています…";
  message.className = "";
  try {
    await signIn(String(data.get("appUrl")), String(data.get("email")), String(data.get("password")));
    message.textContent = "ログインしました。";
    form.reset();
  } catch (e) {
    message.textContent = e instanceof Error ? e.message : String(e);
    message.className = "error";
  }
  await render();
});

document.querySelector("#logout")!.addEventListener("click", async () => {
  await signOut();
  message.textContent = "ログアウトしました。";
  await render();
});

render();
