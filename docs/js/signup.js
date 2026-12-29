import { CLOSES_AT, DOCUMENTS, FIRESTORE, parseId, postJson, request } from "./shared.js";

const $ = (id) => document.getElementById(id);
const form = $("form");
const idInput = $("person-id");
const nameInput = $("person-name");
const submit = $("submit");

const MAX_NAME = 50;
// 送出後沒收到回應的號碼：資料可能其實已經存好了
const unconfirmed = new Set();

/**
 * 用網站伺服器的時間判斷是否截止，避免手機時間不準。真正的把關在 Firebase 規則。
 * refused：Firebase 剛拒絕了登錄。伺服器時間可能因快取慢幾分鐘，此時手機時間已截止也算。
 */
async function isClosed(refused = false) {
  let now = Date.now();
  if (refused && now >= CLOSES_AT) return true;
  try {
    const { headers } = await request(`robots.txt?t=${now}`, { method: "HEAD" }, 5000);
    now = Date.parse(headers.get("Date")) || now;
  } catch { /* 讀不到就用手機時間 */ }
  return now >= CLOSES_AT;
}

function showResult(text, done) {
  form.hidden = true;
  const result = $("result");
  result.hidden = false;
  result.textContent = text;
  result.classList.toggle("done", done);
  result.focus();
}

function setError(input, errorId, message) {
  $(errorId).textContent = message;
  if (message) input.setAttribute("aria-invalid", "true");
  else input.removeAttribute("aria-invalid");
}

function validate() {
  const id = parseId(idInput.value);
  const name = nameInput.value.trim();
  const idError = !idInput.value.trim() ? "請填寫學號/工號。"
    : !id ? "格式錯誤，請檢查英文字母和數字的個數。" : "";
  const nameError = !name ? "請填寫姓名。"
    : name.length > MAX_NAME ? `姓名最多 ${MAX_NAME} 個字。` : "";
  setError(idInput, "id-error", idError);
  setError(nameInput, "name-error", nameError);
  if (idError) idInput.focus();
  else if (nameError) nameInput.focus();
  return idError || nameError ? null : { id, name };
}

/** 只在號碼不存在時新增；登錄時間由 Firebase 伺服器填入。 */
function register({ id, name }) {
  return postJson(`${FIRESTORE}${DOCUMENTS}:commit`, {
    writes: [{
      update: {
        name: `${DOCUMENTS}/registrations/${id}`,
        fields: { id: { stringValue: id }, name: { stringValue: name } },
      },
      updateTransforms: [{ fieldPath: "createdAt", setToServerValue: "REQUEST_TIME" }],
      currentDocument: { exists: false },
    }],
  });
}

async function send(entry) {
  let response;
  try {
    response = await register(entry);
  } catch {
    unconfirmed.add(entry.id);
    $("form-error").textContent = "網路連線失敗，請確認網路後再按一次「登錄」。";
    return;
  }
  if (response.ok) {
    showResult("登錄成功", true);
  } else if (response.status === 409) {
    setError(idInput, "id-error", unconfirmed.has(entry.id)
      ? "此學號/工號已登錄過。剛才連線中斷前，資料可能已經登錄完成。"
      : "此學號/工號已登錄過");
  } else if (response.status === 403) {
    if (await isClosed(true)) showResult("登錄已截止", false);
    else $("form-error").textContent = "目前無法登錄，請洽現場工作人員。";
  } else {
    if (response.status >= 500) unconfirmed.add(entry.id);
    $("form-error").textContent = "系統忙碌中，請稍後再按一次「登錄」。";
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (submit.disabled) return;
  $("form-error").textContent = "";
  const entry = validate();
  if (!entry) return;
  submit.disabled = true;
  submit.textContent = "登錄中…";
  try {
    await send(entry);
  } finally {
    submit.disabled = false;
    submit.textContent = "登錄";
  }
});

idInput.addEventListener("input", () => setError(idInput, "id-error", ""));
nameInput.addEventListener("input", () => setError(nameInput, "name-error", ""));

if (await isClosed()) showResult("登錄已截止", false);
