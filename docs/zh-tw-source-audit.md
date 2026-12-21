# ZH-01 繁中剪貼簿與來源稽核

稽核日期：2026-12-21。基準為 PR #1 的 bootstrap commit `d91d6a0f5a43c76452fcf14bc5fb7a4e8bcf890c`。已取得公開玩家回報作為剪貼簿格式證據。POE2DB 個別頁面的來源核對仍受阻，功能切片維持暫停。

## 剪貼簿格式證據

下列回報包含完整的物品文字區塊，並標示遊戲、realm 與客戶端語系。版本號是回報工具的版本。未自行重現遊戲內複製，亦未取得將完整回報納入測試資料的許可。

| 公開回報 | 環境與日期 | 可核對的格式 |
| --- | --- | --- |
| [聖禮箭袋 #131](https://github.com/Hsiung-Shao/exile-appraiser/issues/131) | PoE2 台服、`cmn-Hant`、工具 0.6.9、2026-12-15 | 魔法裝備，有 CRLF、分隔線、固定詞綴與附階層的後綴。一般欄位用 ASCII 冒號，階層用全形冒號。數值與範圍出現在同一詞綴行。 |
| [從無到有 #172](https://github.com/Hsiung-Shao/exile-appraiser/issues/172) | PoE2 台服、`cmn-Hant`、工具 0.8.4、2026-12-20 | 傳奇珠寶，有 CRLF、名稱和底材各一行、物品等級、無階層的傳奇詞綴標頭與獨立污染狀態行。 |
| [神化長杖 #177](https://github.com/Hsiung-Shao/exile-appraiser/issues/177) | PoE2 國際服、`cmn-Hant`、工具 0.8.4、2026-12-21 | 魔法長杖，有 LF、附名稱及階層的前綴標頭、詞綴標籤、內嵌數值範圍，另有英文 `(augmented)` 標記。 |

這些回報涵蓋 `物品種類`、`稀有度`、`物品等級` 與進階詞綴格式。仍需同一件台服裝備的普通及進階複製原文、可對照的英文原文與遊戲版本，才能驗證名稱拆分、普通複製中的合計值，以及兩條路徑是否得到相同的 canonical 結果。

## 25 筆來源核對

- [參考 JSON](zh-tw-currency-reference.json) 的 25 筆全部通過結構檢查。英文名稱、繁中名稱、Metadata ID 與來源 URL 各自唯一，ID 與 URL 均符合預期格式。與隨附 RePoE PoE2 `1.0.0.5.3` 的 `bases` 依 ID 比對，該表未收錄這 25 筆通貨，因此無法用它交叉驗證。
- 嘗試讀取 [站方授權聲明](https://poe2db.tw/tw/General_disclaimer) 與 [蛻變石的個別來源頁](https://poe2db.tw/tw/Orb_of_Transmutation) 時，雲端 HTTPS 代理在 CONNECT 階段回傳 403。所有 25 筆仍待逐頁核對中英名稱與 Metadata ID。本次獨立來源核對為 0/25，既有記錄保留為 reference-only。POE2DB 的批量資料授權與再散布許可仍待釐清。
- 查閱 [poe2-tw-affix-viewer 的 README、NOTICE、app.js 與更新腳本](https://github.com/DeWitt1336/poe2-tw-affix-viewer/tree/6d9c7881564a68d05421d7b7910bb3602abdcb2d)。該版 parser 當作進階詞綴標頭的條件包含英文 `Modifier`，無法驗證公開回報中的台服標頭。更新腳本按頁面順序配對同一 href 的項目，也用 `zip` 配對等長的中英詞綴清單。ZH-01 需要以穩定 ID 核對每筆資料，遇到重複或衝突則拒絕映射。NOTICE 分別列出程式碼 GPL-3.0-only 與 POE2DB 資料 CC BY-NC-SA 3.0；本次未匯入程式碼、資料或完整剪貼簿。

## 下一個可驗證切片

以台服魔法箭袋為候選，只收一個底材及一個後綴。取得同件裝備的台服普通和進階剪貼簿文字，以及能對上該物品的英文證據。保留原始換行、標點與數值，註明 realm、客戶端版本、複製方式和日期，讓提供者確認可用於測試。另取得該底材的 POE2DB Metadata ID、後綴的穩定 Mod ID 和對應 Stat ID，記錄來源頁、版本或觀察日期與使用權限。若原文或來源資料僅允許本機使用，先在 Git checkout 外保留獲准的最小資料做本機驗證，再確認可公開的測試資料範圍。

實作時沿用 `src/item/parser.ts` 和 `src/item/french.ts` 的語系架構，並用同一組格式證據調整 `src-tauri/src/item_copy.rs` 的原生前綴判定。對照既有 EN/FR/ES 測試驗證 canonical 底材、詞綴、階層與數值。為未知或歧義案例加入測試，要求原文可見且無 canonical 指派。翻譯資料宜採獨立的最小本機資料層，或使用類似 `src/mod-data.ts` 中西文欄位的 bundled fallback。加測遠端 payload 缺少繁中欄位時仍可解析同一底材與詞綴。這些驗收需等映射與解析實作後執行。

本次提交僅涵蓋稽核。待完成項目包括逐頁核對、取得可提交的 fixture、實作與資料刷新驗收、Windows 原生檢查、exact-head CI 及獨立審查。
