// 用真正的網頁檔案與安全規則測試，只把 Firebase 網址改接到本機模擬器。執行方式見 README。
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const OUT = process.env.OUT ?? "/tmp";
const PROJECT = "demo-tongqu";
const PASSWORD = "correct-horse-battery";
const EMAIL = "admin@tongqu-signup.firebaseapp.com";
const root = fileURLToPath(new URL("../public", import.meta.url));
const hosting = JSON.parse(await readFile(new URL("../firebase.json", import.meta.url))).hosting;
const types = { html: "text/html", js: "text/javascript", css: "text/css", webp: "image/webp", png: "image/png", woff2: "font/woff2", txt: "text/plain" };

const server = createServer(async (req, res) => {
  let path = new URL(req.url, "http://x").pathname;
  for (const { key, value } of hosting.headers[0].headers) res.setHeader(key, value);
  if (path === "/__/firebase/init.json") return res.end(JSON.stringify({ apiKey: "fake" }));
  if (path === "/") path = "/index.html";
  if (!path.includes(".")) path += ".html";
  try {
    const body = await readFile(root + path);
    res.setHeader("Content-Type", types[path.split(".").pop()]);
    res.end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0);
const base = `http://localhost:${server.address().port}`;

const signUp = await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD, returnSecureToken: true }),
});
assert.ok(signUp.ok, await signUp.text());

// Linux 沒有設定 UTF-8 語系時，Chromium 會把中文檔名改成 download
const browser = await chromium.launch({ env: { ...process.env, LC_ALL: "C.UTF-8" } });
let mode = "normal"; // normal | offline | lost（資料已寫入但回應遺失） | busy
let serverDate = null;
let writes = 0;

async function openPage(path, options = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, acceptDownloads: true, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => { throw e; });
  page.problems = [];
  page.on("console", (m) => { if (process.env.DEBUG) console.log(m.text()); if (/Content Security Policy/i.test(m.text())) page.problems.push(m.text()); });
  await page.route("https://firestore.googleapis.com/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fallback();
    if (request.method() === "POST") writes++;
    if (mode === "offline") return route.abort();
    if (mode === "busy") return route.fulfill({ status: 503, headers: { "access-control-allow-origin": "*" }, body: "{}" });
    const swap = (s) => s?.replaceAll("projects/tongqu-signup/", `projects/${PROJECT}/`);
    const headers = { "Content-Type": "application/json" };
    if (request.headers().authorization) headers.Authorization = request.headers().authorization;
    const r = await fetch(swap(request.url()).replace("https://firestore.googleapis.com", "http://127.0.0.1:8080"), { method: request.method(), headers, body: swap(request.postData()) ?? undefined });
    const body = await r.text();
    if (r.status >= 400 && ![403, 409].includes(r.status)) console.log(request.method(), request.url(), r.status, body);
    if (mode === "lost") return route.abort();
    return route.fulfill({ status: r.status, headers: { "access-control-allow-origin": "*", "content-type": "application/json" }, body });
  });
  await page.route("https://identitytoolkit.googleapis.com/**", async (route) => {
    const url = route.request().url().replace("https://", "http://127.0.0.1:9099/");
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: route.request().postData() });
    return route.fulfill({ status: r.status, headers: { "access-control-allow-origin": "*", "content-type": "application/json" }, body: await r.text() });
  });
  await page.route("**/robots.txt*", async (route) => {
    const r = await route.fetch();
    return route.fulfill({ response: r, headers: { ...r.headers(), ...(serverDate && { date: serverDate }) } });
  });
  await page.goto(base + path, { waitUntil: "networkidle" });
  return page;
}

async function submit(page, id, name) {
  await page.fill("#person-id", id);
  await page.fill("#person-name", name);
  await page.click("#submit");
  await page.waitForFunction(() => !document.getElementById("submit").disabled);
}
const text = (page, id) => page.textContent(`#${id}`);
let count = 0;
async function check(label, run) { await run(); count++; console.log("✓", label); }

async function registers(id, name) {
  const page = await openPage("/");
  await submit(page, id, name);
  assert.equal(await text(page, "result"), "登錄成功");
  assert.equal(await page.isVisible("#form"), false);
  assert.deepEqual(page.problems, []);
  return page;
}

await check("學號（7 個數字）可登錄", async () => {
  const page = await openPage("/");
  await page.screenshot({ path: `${OUT}/signup.png` });
  await submit(page, "b1234567", "王小明");
  assert.equal(await text(page, "result"), "登錄成功");
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/success.png` });
});
await check("工號（9 個數字）可登錄", () => registers("A123456789", "陳老師"));
await check("全形字與前後空格會自動處理", () => registers(" ｂ７６５４３２１　", "  林小華 "));
await check("大小寫視為同一號碼，重複時拒絕", async () => {
  const page = await openPage("/");
  await submit(page, "B1234567", "別人");
  assert.equal(await text(page, "id-error"), "此學號/工號已登錄過");
  await page.screenshot({ path: `${OUT}/duplicate.png` });
});
await check("格式不符時不會送出", async () => {
  const page = await openPage("/");
  const before = writes;
  for (const bad of ["", "b123456", "b12345678", "b1234567890", "12345678", "bb1234567", "b123 4567", "ß1234567", "ı1234567"]) {
    await submit(page, bad, "測試");
    assert.notEqual(await text(page, "id-error"), "", bad);
  }
  await submit(page, "b1111111", " 　 ");
  assert.equal(await text(page, "name-error"), "請填寫姓名。");
  await submit(page, "b1111111", "字".repeat(51));
  assert.match(await text(page, "name-error"), /最多 50/);
  assert.equal(writes, before);
});
await check("姓名 50 字可登錄", () => registers("b1111111", "字".repeat(50)));
await check("特殊符號原樣保存", () => registers("b2222222", '=1+1 <b>&"x"'));
await check("連按兩次只送出一次", async () => {
  const page = await openPage("/");
  const before = writes;
  await page.fill("#person-id", "b3333333");
  await page.fill("#person-name", "張三");
  await page.evaluate(() => { const f = document.getElementById("form"); f.requestSubmit(); f.requestSubmit(); });
  await page.waitForSelector("#result:not([hidden])");
  assert.equal(writes, before + 1);
});
await check("兩支手機同時登錄同一號碼，只有一支成功", async () => {
  const pages = await Promise.all([openPage("/"), openPage("/")]);
  await Promise.all(pages.map((p, i) => submit(p, "b4444444", `同時${i}`)));
  const results = await Promise.all(pages.map((p) => text(p, "result")));
  assert.equal(results.filter((r) => r === "登錄成功").length, 1);
});
await check("網路失敗提示重試，恢復後可登錄", async () => {
  const page = await openPage("/");
  mode = "offline";
  await submit(page, "b5555555", "李四");
  assert.match(await text(page, "form-error"), /網路連線失敗/);
  mode = "busy";
  await page.click("#submit");
  await page.waitForFunction(() => /忙碌/.test(document.getElementById("form-error").textContent));
  mode = "normal";
  await submit(page, "b5555555", "李四");
  assert.equal(await text(page, "result"), "登錄成功");
});
await check("已寫入但回應遺失，重試時說明可能已完成", async () => {
  const page = await openPage("/");
  mode = "lost";
  await submit(page, "b6666666", "趙六");
  mode = "normal";
  await submit(page, "b6666666", "趙六");
  assert.match(await text(page, "id-error"), /已登錄過。剛才連線中斷前/);
});
await check("04/16 最後一秒仍開放，04/17 00:00 起截止", async () => {
  serverDate = "Fri, 16 Apr 2027 15:59:59 GMT";
  assert.equal(await (await openPage("/")).isVisible("#form"), true);
  serverDate = "Fri, 16 Apr 2027 16:00:00 GMT";
  const page = await openPage("/");
  assert.equal(await text(page, "result"), "登錄已截止");
  assert.equal(await page.isVisible("#form"), false);
  await page.screenshot({ path: `${OUT}/closed.png` });
  serverDate = null;
});

for (let i = 0; i < 320; i++) { // 超過一頁（300 筆）
  const name = `projects/${PROJECT}/databases/(default)/documents/registrations/C${String(i).padStart(7, "0")}`;
  const r = await fetch(`http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents:commit`, {
    method: "POST", body: JSON.stringify({ writes: [{ update: { name, fields: { id: { stringValue: name.split("/").pop() }, name: { stringValue: `測試${i}` } } }, updateTransforms: [{ fieldPath: "createdAt", setToServerValue: "REQUEST_TIME" }] }] }),
  });
  assert.ok(r.ok, await r.text());
}
const TOTAL = 9 + 320;

const admin = await openPage("/admin");
await check("後台：密碼錯誤看不到名單", async () => {
  await admin.screenshot({ path: `${OUT}/admin-login.png` });
  await admin.fill("#password", "wrong-password");
  await admin.click("#login-button");
  await admin.waitForFunction(() => document.getElementById("login-error").textContent);
  assert.equal(await text(admin, "login-error"), "密碼錯誤，請再試一次。");
  assert.equal(await admin.isVisible("#list"), false);
});
await check("後台：密碼正確可看到全部名單", async () => {
  await admin.fill("#password", PASSWORD);
  await admin.click("#login-button");
  await admin.waitForSelector("#list:not([hidden])");
  assert.equal(await text(admin, "count"), `共 ${TOTAL} 人`);
  assert.equal(await admin.locator("#rows tr").count(), TOTAL);
  assert.match(await admin.textContent("#rows tr:first-child"), /^C0000319/, "最新的在最前面");
  assert.deepEqual(admin.problems, []);
});
await check("後台：可用號碼或姓名搜尋", async () => {
  await admin.fill("#search", "b1234567");
  assert.equal(await admin.locator("#rows tr").count(), 1);
  assert.match(await text(admin, "rows"), /B1234567王小明20\d\d\/\d\d\/\d\d \d\d:\d\d:\d\d/);
  await admin.fill("#search", "<b>");
  assert.equal(await admin.locator("#rows tr").count(), 1);
  await admin.fill("#search", "不存在");
  assert.equal(await text(admin, "empty"), "找不到符合的號碼或姓名。");
  await admin.fill("#search", "小");
  await admin.screenshot({ path: `${OUT}/admin-list.png` });
});
await check("後台：匯出完整 Excel", async () => {
  const [download] = await Promise.all([admin.waitForEvent("download"), admin.click("#export")]);
  assert.match(download.suggestedFilename(), /^童趣探索館登錄名單_\d{8}\.xlsx$/);
  await download.saveAs(`${OUT}/export.xlsx`);
});
await check("後台：重新載入後需再輸入密碼", async () => {
  await admin.reload();
  assert.equal(await admin.isVisible("#login"), true);
  assert.equal(await admin.isVisible("#list"), false);
});
await check("沒有密碼無法直接讀取名單", async () => {
  const r = await fetch(`http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/registrations`);
  assert.equal(r.status, 403);
});
const wide = await openPage("/", { viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 });
await wide.screenshot({ path: `${OUT}/wide.png` });
const small = await openPage("/", { viewport: { width: 320, height: 568 }, deviceScaleFactor: 1 });
assert.ok(await small.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "320px 寬不可左右捲動");
await small.screenshot({ path: `${OUT}/small.png`, fullPage: true });

console.log(`${count} 項全部通過`);
await browser.close();
server.close();
