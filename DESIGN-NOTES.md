# Explore 山林 × 溪流｜設計試作
本 PR 只更動 Explore 視覺層，供品牌驗收。未更動公開狀態、資料庫、活動、報名、API、SEO 路由或合作連結。

- Hero：使用者偏好先前的日夜森林插畫，因此恢復已驗收的 SVG，保留新版 Header 和兩行標題；路線真實封面仍由 CMS 提供。
- 色彩 tokens：森林 #183D36、溪流 #377F83、霧白 #F3F6F5、夜藍 #142832、琥珀 #C4773D。第二版加強 Hero 為深翡翠綠 / 午夜藍，主要 CTA 與日月為亮琥珀 #FFD478，以提高明暗與色彩反差。互動文字/按鈕使用符合對比的深、淺衍生色；日夜是同一組語意變數而非兩套排版。
- 排版：有節奏的寬幅日夜插畫、清楚的標題斷行、固定 4/2/1 欄已驗收的卡片、較小圓角、沒有裝飾漸層、少量指示色。
- 互動：保留原篩選、搜尋、分組、場次、獨立路線頁；新增日夜自動/手動選擇（同分頁 sessionStorage，預設自動），適度 hover、鍵盤焦點及 reduced motion。
- Header 試作：同一 nav 標記由路線生成器複用，保留 Shopping、中英標籤、Logo 與 favicon。驗收後才將元件和 tokens 移回 Home 的 shared 目錄，讓各站共用；此 PR 不動 Home。
- 工作流程：Figma 的 variables / modes 與 auto layout 概念 → CSS 語意 tokens、響應式 grid → 實際 Chrome 測試（320/390/1280）與 Playwright 的公開資料離線預覽。沒有新增第三方正式站套件、費用或分析追蹤。
