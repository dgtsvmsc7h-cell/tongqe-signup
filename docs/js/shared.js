export const PROJECT_ID = "tongqu-signup";
/** Firebase 網頁設定裡的 apiKey。它只用來識別專案，不是密碼；資料由安全規則保護。 */
export const API_KEY = "AIzaSyCqvkStWfhmeSyPRrPkdexVsXdBcYfSFII";
export const DOCUMENTS = `projects/${PROJECT_ID}/databases/(default)/documents`;
export const FIRESTORE = "https://firestore.googleapis.com/v1/";

/** 台灣時間 2027/04/17 00:00，即 04/16 結束。安全規則中也有同一個時間。 */
export const CLOSES_AT = Date.parse("2027-04-17T00:00:00+08:00");

/** 全形轉半形、去除前後空格、轉大寫；格式不符時回傳 null。 */
export function parseId(raw) {
  const text = raw.normalize("NFKC").replace(/[\u200B-\u200D\u2060]/g, "").trim();
  return /^[A-Za-z](\d{7}|\d{9})$/.test(text) ? text.toUpperCase() : null;
}

/** fetch 加上逾時；行動網路卡住時不會無限等待。 */
export async function request(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { cache: "no-store", ...options, signal: controller.signal });
    const body = await response.json().catch(() => null);
    return { status: response.status, ok: response.ok, body, headers: response.headers };
  } finally {
    clearTimeout(timer);
  }
}

export function postJson(url, data) {
  return request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}
