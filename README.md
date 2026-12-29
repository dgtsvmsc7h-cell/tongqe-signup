# 童趣探索館登錄系統

參與者用手機填寫學號/工號與姓名完成登錄，同一號碼在活動期間只能登錄一次。

| 頁面 | 網址 | 用途 |
| --- | --- | --- |
| 登錄頁 | `/` | 參與者登錄，2027/04/16 結束後自動關閉 |
| 後台 | `/admin` | 輸入密碼後查看、搜尋名單，匯出 Excel |

## 檔案

- `public/`：網站本身，由 Firebase Hosting 提供，沒有建置步驟。
- `firestore.rules`：安全規則的備份，也供測試使用。**部署網站不會更新規則**，規則要在 Firebase 主控台發布。
- `tests/e2e.mjs`：用真正的網頁和規則，在本機模擬器上測試。
- `tools/subset-font.sh`：改了頁面文字後重新產生字型檔。

名單和後台密碼只存在 Firebase，不要放進這個儲存庫。

## 部署

Firebase 專案需先註冊一個「網頁應用程式」，後台才讀得到 Firebase 設定。

```sh
firebase deploy --only hosting --project tongqu-signup
```

## 修改截止時間

`public/js/shared.js` 的 `CLOSES_AT` 和安全規則的 `isOpen()` 要一起改。

## 測試

需要 Node.js、Playwright、firebase-tools 和 Java 25：

```sh
firebase emulators:exec --config firebase.test.json --project demo-tongqu --only firestore,auth "node tests/e2e.mjs"
```

## 授權

粉圓字型（Huninn）採 SIL Open Font License，見 `public/assets/huninn-OFL.txt`。
