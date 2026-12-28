# PCC Tender Demo

用本機工作台抓台灣標案、試算規則和下載 CSV。需要共用報表時，可用你選擇的 Google 帳號建立專用試算表。GitHub 只負責版本管理與建置。

## 快速開始

安裝含 npm 的 Node.js 24 或更新版本，在原始碼目錄執行以下指令。執行本機工作台不需要 npm install。

```sh
node --test
node --use-system-ca app.cjs
```

macOS 和 Linux 預設將設定與最近一次清單存入 `~/.local/share/PCC-Tender-Demo/data`。若要沿用已授權的 clasp，請先確認帳號，再以以下指令啟動。此模式直接使用該使用者的預設 clasp 授權，無須複製登入檔。預設啟動則使用專用授權。

```sh
clasp show-authorized-user
PCC_USE_CLASP=1 node --use-system-ca app.cjs
```

## 每次抓取只保留一份清單

- 選擇公告日及來源，按「抓取公告」。任一來源成功就會替換本機清單，包含查無當日案件的情形。所有來源都失敗時保留前次結果。看「來源狀態」確認哪些站有完整回應。
- 在案名下展開「人工覆核」，儲存本次判斷和備註，再按「同步報表」。覆核不改變自動初篩或規則。重新抓取會取代整批覆核，需留存時先匯出 CSV。
- 報表只顯示本次初篩通過、全部公告、市場情報、來源狀態。系統不建立歷史資料庫，不會自動寄信或安裝定時觸發器。
- 臺北住都依清單公告日降冪翻頁，讀到較早日期才停，同日跨頁會繼續讀取。暫時性錯誤最多重試兩次。當日招標公告會嘗試補讀截止日和預算，詳情失敗仍保留清單並標示部分結果。歷史招標與決標只列入市場情報。讀取筆數是實際檢查的列數。

## Windows 安裝程式

1. 在 Windows 10 或 11 的 x64 或 ARM64 電腦開啟 PCC-Tender-Demo-Setup.exe，安裝時需連網。這是未簽章的自行建置程式，請先確認檔案來源及 SHA-256，遵守裝置的執行政策。也可從下方步驟自行建置。
2. 安裝程式會向 nodejs.org 下載可攜版 Node.js 24.24.0，驗證壓縮檔和執行檔的 SHA-256，安裝到目前使用者目錄，建立桌面捷徑並啟動工作台。不用系統管理員、預裝 Node.js、同步磁碟或手動複製配對檔。
3. 先用 7 筆模擬資料測試。開啟「初篩規則」，在「優先排除」加上「印表機」，按「預覽差異」會看到 5 筆變 4 筆。按「儲存並重算」後可「還原上一版」。這個示範保留預設規則的廣泛納入特性，實際投標前請人工複核。
4. 選公告日期，展開「資料來源」確認勾選，按「抓取公告」。可用分類卡片、搜尋與「查看評分依據」複核，或匯出全部及通過 CSV。關閉主控台視窗即可停止本機服務。下次開啟桌面 PCC Tender Demo 或執行 %LOCALAPPDATA%\PCC-Tender-Demo\app-1.0.0\Start Demo.cmd。一次開一個工作台。
5. 要啟用 Google，請按「連接 Google → 登入並初始化」，在授權畫面核對**示範帳號**。首次會向 npm 取得 @google/clasp 3.4.1。若已先抓取資料，連線後再按一次「同步報表」。模擬資料不能同步。

## Google 工作區

首次初始化時，若 OAuth 專案的 Sheets API 回傳 SERVICE_DISABLED，程式會用 Drive 匯入整份 XLSX 至同一份專用 Google 試算表，再匯出驗證四頁名稱、筆數與公告日。此模式會替換整個活頁簿，請勿在其中新增分頁、填寫覆核或放入其他資料。程式發現分頁異動或修改時間及內容不符會停止。需要自行編輯時請先另外製作副本。詳見 [Google Drive 匯入說明](https://developers.google.com/workspace/drive/api/guides/manage-uploads#import_to_google_docs_types)。


- 由本機產生 UUID，第一次連線會在登入者的雲端硬碟建立「PCC Demo｜標案初篩」和「PCC Demo｜私人資料暫存.json」，配置初篩通過、全部公告、市場情報、來源狀態分頁。按「開啟試算表」查看。第一次同步才寫入公告。可重試初始化，已配對的檔案會沿用。
- 本機使用 clasp 預設 OAuth 權限，包含 Drive 檔案、雲端硬碟中繼資料、Apps Script 管理等。請查看實際同意頁。只在確認所有權、工作區標記、角色及可寫權限後更新資料。暫存檔請保持私人，不要改名或刪除四個報表分頁。報表為當次快照，每次覆寫四頁，請另存需留存的資料。雲端試算表和暫存檔為兩次請求，若失敗請重試同步。
- 完成連線後，每次成功取得政府電子採購網資料（包括鏡像）就自動同步所選來源，即使某一住都來源失敗。只抓住都或促參時可按「同步報表」手動覆蓋。修改規則或匯入 HTML 後也要手動同步。程式沒有背景排程。
- 選用的 Apps Script 選單僅供導覽。若未啟用，可由示範帳號在 [Apps Script 設定](https://script.google.com/home/usersettings) 開啟 API，再按「重試安裝選單」並重新整理試算表。API 受組織限制時仍可用本機。抓取及規則編輯都從桌面工作台操作。
- 企業帳號可能限制第三方 OAuth。若預設用戶端被拒或 Google API 未啟用，可在自己的 Google Cloud 專案啟用 Drive、Sheets 和 Apps Script API、設定同意畫面及測試使用者，建立桌面應用程式 OAuth 用戶端，把下載的 JSON 存在下方 data\google\client.json 再首次登入。需要組織允許這些權限。
- 工作台只在 127.0.0.1 暫時開放。請勿分享主控台私人網址。使用 Windows 專用授權時，配對及授權只存於 %LOCALAPPDATA%\PCC-Tender-Demo\data，含 workspace.json、google\.clasprc.json、目前和上一版規則、上次實測清單。授權檔是本機明文，需保護 Windows 帳號。**請勿把 data、Google 用戶端或登入檔上傳 GitHub 或交給 AI**。
- 重新授權同一帳號時，先關閉工作台，將該 Demo 自己的 google\.clasprc.json 改名後重開。要切換另一帳號，先匯出規則、關閉工作台，將整個 Demo 的 data 改名留存，再啟動及連線，會建立新配對。新電腦也會獨立建立工作區。重裝保留 data，既有程式移至 previous-時間戳記。解除安裝時可關閉工作台，備份必要資料後移除該專用目錄與捷徑。雲端檔案保留，若需撤銷授權，請先確認其他工具是否共用同一 clasp 授權。

## 公告範圍

依台灣公告日彙整。政府電子採購網核對頁數、日期、筆數與連結，原站不可用時嘗試 pcc-api.openfun.app，會標示鏡像，部分欄位可能缺漏。住都中心使用各站目前可閱清單，無法保證歷史完整。促參網按日期查詢，再逐案比對歷程。決標、流廢標及議簽約結果歸入市場情報。通過只表示命中規則，請核對原文、截止時間及資格。

來源欄的「讀取」為網站清單觀測值，「當日」依公告日比對。未取得會顯示破折號。網站改版或禁止存取時，請確認原站與網路政策。若能正常開啟 [臺北住都採購專區](https://thurc.org.taipei/ThurcTaipei/Portal/Procurement)，可以先抓同一天其他來源，再把公開清單「網頁，僅 HTML」另存，從資料來源逐頁匯入。只會合併指定日期可辨識的列，請自行確認頁數。若當次所有來源失敗會保留上一次資料。

## 在自己的 GitHub 建置

解壓後在自己的空白儲存庫根目錄放入原始碼，保留 .github/workflows/build.yml 與 .gitignore。在 Actions 選 Build PCC Tender Demo，再按 Run workflow。完成後下載 PCC-Tender-Demo-Windows artifact 並解壓。也可推送 v 開頭的版本標籤觸發建置。建置過程不用 Google 憑證。GitHub Pages 無法直接執行這套本機程式。

開發者可使用 Windows、Node.js 24 含 npm 和 Windows PowerShell 5.1 或 PowerShell 7，在原始碼根目錄執行下列命令。一般工作台與正式安裝的 Demo 共用同一使用者的 Demo 資料夾，測試套件自行隔離。

~~~powershell
node --test
./build.ps1
./dist/PCC-Tender-Demo-Setup.exe --check
node --use-system-ca app.cjs
~~~

--check 會在暫存目錄驗證可攜版 Node.js、npm、範例及本機服務後結束。測試使用模擬的 Google API。無須 npm install。可用 node --use-system-ca lib/collect.cjs 2026-12-28 taipei newtaipei ppp 只查三站，JSON 寫至標準輸出。詳細規則見 [AI-PROMPT.md](AI-PROMPT.md)。

參考 [clasp](https://github.com/google/clasp)、[Apps Script API](https://developers.google.com/apps-script/api/how-tos/enable) 及 [Sheets 批次更新授權範圍](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/batchUpdate)。

## 授權

程式以 [MIT](LICENSE) 授權。各來源的公告、附件及外部工具依原提供者的使用條款辦理。
