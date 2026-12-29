import { DOCUMENTS, FIRESTORE, postJson, request } from "./shared.js";
import { buildXlsx } from "./xlsx.js";

// 不是密碼，也不是真實信箱：Firebase 後台專用帳號的固定名稱
const ADMIN_EMAIL = "admin@tongqu-signup.firebaseapp.com";

const $ = (id) => document.getElementById(id);
const timeFormat = new Intl.DateTimeFormat("zh-TW", {
  timeZone: "Asia/Taipei", hourCycle: "h23",
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
});

// 只留在記憶體，關閉或重新載入頁面後需再輸入密碼
let token = null;
let people = [];

class SignInExpired extends Error {}

async function apiKey() {
  const { ok, body } = await request("/__/firebase/init.json");
  if (!ok || !body?.apiKey) throw new Error("missing Firebase web app config");
  return body.apiKey;
}

/** 密碼由 Firebase 檢查。成功時回傳空字串，否則回傳要顯示的訊息。 */
async function signIn(password) {
  const url = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(await apiKey())}`;
  const { ok, body } = await postJson(url, { email: ADMIN_EMAIL, password, returnSecureToken: true });
  if (ok) {
    token = body.idToken;
    return "";
  }
  const code = body?.error?.message ?? "";
  if (/^(INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD)/.test(code)) return "密碼錯誤，請再試一次。";
  if (/^TOO_MANY_ATTEMPTS/.test(code)) return "錯誤次數過多，請過幾分鐘再試。";
  return `無法登入，請檢查 Firebase 的後台帳號設定。（${code || "未知原因"}）`;
}

/** 分頁讀完整份名單，新的在前。 */
async function loadPeople() {
  const loaded = [];
  let pageToken = "";
  do {
    const query = `pageSize=300&pageToken=${encodeURIComponent(pageToken)}`;
    const { status, ok, body } = await request(`${FIRESTORE}${DOCUMENTS}/registrations?${query}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (status === 401) throw new SignInExpired();
    if (!ok) throw new Error(`list failed: ${status}`);
    for (const { fields } of body.documents ?? []) {
      loaded.push({
        id: fields.id?.stringValue ?? "",
        name: fields.name?.stringValue ?? "",
        time: new Date(fields.createdAt?.timestampValue),
      });
    }
    pageToken = body.nextPageToken ?? "";
  } while (pageToken);
  people = loaded.sort((a, b) => b.time - a.time);
}

function render() {
  const query = $("search").value.normalize("NFKC").trim().toUpperCase();
  const shown = people.filter(({ id, name }) =>
    id.includes(query) || name.normalize("NFKC").toUpperCase().includes(query));
  $("rows").replaceChildren(...shown.map(({ id, name, time }) => {
    const row = document.createElement("tr");
    for (const text of [id, name, timeFormat.format(time)]) {
      row.insertCell().textContent = text;
    }
    return row;
  }));
  $("count").textContent = query
    ? `共 ${people.length} 人，符合 ${shown.length} 人`
    : `共 ${people.length} 人`;
  $("empty").hidden = shown.length > 0;
  $("empty").textContent = query ? "找不到符合的號碼或姓名。" : "還沒有人登錄。";
  $("export").disabled = people.length === 0;
}

function showLogin(message) {
  token = null;
  people = [];
  $("rows").replaceChildren();
  $("list").hidden = true;
  $("login").hidden = false;
  $("login-error").textContent = message;
  $("password").focus();
}

$("login").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = $("login-button");
  if (button.disabled) return;
  const password = $("password").value;
  $("login-error").textContent = password ? "" : "請輸入密碼。";
  if (!password) return;
  button.disabled = true;
  try {
    const problem = await signIn(password);
    if (problem) {
      $("login-error").textContent = problem;
      return;
    }
    await loadPeople();
    $("password").value = "";
    $("search").value = "";
    $("list-error").textContent = "";
    $("login").hidden = true;
    $("list").hidden = false;
    render();
  } catch (error) {
    console.error(error);
    $("login-error").textContent = "無法讀取名單，請確認網路後再試一次。";
  } finally {
    button.disabled = false;
  }
});

$("refresh").addEventListener("click", async () => {
  $("refresh").disabled = true;
  $("list-error").textContent = "";
  try {
    await loadPeople();
    render();
  } catch (error) {
    if (error instanceof SignInExpired) showLogin("登入已逾時，請重新輸入密碼。");
    else $("list-error").textContent = "無法更新名單，請確認網路後再試一次。";
  } finally {
    $("refresh").disabled = false;
  }
});

$("search").addEventListener("input", render);

$("export").addEventListener("click", () => {
  const rows = [...people].reverse().map(({ id, name, time }) => [id, name, time]);
  const file = buildXlsx("登錄名單", ["學號/工號", "姓名", "登錄時間"], rows);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = `童趣探索館登錄名單_${timeFormat.format(new Date()).slice(0, 10).replaceAll("/", "")}.xlsx`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
});
