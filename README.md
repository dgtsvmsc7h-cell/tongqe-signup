# 童趣探索館登錄系統

參與者用手機填寫學號/工號與姓名完成登錄，同一號碼在活動期間只能登錄一次。

- 登錄頁：<https://dgtsvmsc7h-cell.github.io/tongqe-signup/>，2027/04/16 結束後自動關閉
- 後台：網址後面加上 `admin.html`，輸入密碼後可查看、搜尋名單並匯出 Excel

名單和後台密碼只存在 Firebase。**這個儲存庫是公開的，請勿放入名單、密碼或任何個人資料。**

## 檔案

- `docs/`：網站本身，由 GitHub Pages 直接提供，沒有建置步驟。
- `firestore.rules`：安全規則的備份，也供測試使用。修改這個檔案不會影響線上規則，規則要在 Firebase 主控台發布。
- `tests/e2e.mjs`：用真正的網頁和規則，在本機模擬器上測試。

## 修改截止時間

`docs/js/shared.js` 的 `CLOSES_AT` 和安全規則的 `isOpen()` 要一起改。

## 測試

需要 Node.js、Playwright、firebase-tools 和 Java 25：

```sh
firebase emulators:exec --config firebase.test.json --project demo-tongqu --only firestore,auth "node tests/e2e.mjs"
```
