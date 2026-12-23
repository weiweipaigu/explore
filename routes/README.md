# SEO 1.2 — 路線自動同步
- 公開站採 GitHub Pages 自訂 Actions 部署。合併後到 Settings > Pages > Build and deployment > Source 選 GitHub Actions；保留既有 custom domain explore.weiweipaigu.com。
- Actions > Sync public routes and deploy Pages > Run workflow（main）手動同步；定時為每小時第 23 分，GitHub 可能延遲或停用長期未活動的排程。
- 讀取現有匿名 API 金鑰及公開路線欄位，不讀取報名或私人資料；不需新的 secret、SQL、套件或付費 API。
- 每次從乾淨 artifact 生成完整公開頁及 sitemap（Explore 首頁暫停顯示獨立路線介紹索引與卡片入口，分享改用 ?route=ID 定位卡片；既有獨立頁網址及搜尋索引仍保留，同步使用同一份公開資料）。取消公開/刪除路線後，下次成功部署即移除對應靜態頁面。舊連結可能回傳 404；Google 移除索引需另行等待。舊 Git 歷史及搜尋快取不會消失，勿將敏感內容設為公開。
- API 或生成失敗會停止部署，上一版網站維持不變。取消公開後如需立即移除，請手動執行並確認部署成功。
- main 內原有 routes/1 至 7 是 SEO 1.1 的舊快照，Actions 不會直接發布這些快照，也不會自動提交到 main。不要切回 branch-based publishing，否則會回到舊資料。
- 本機測試：python3 scripts/build_routes.py --output /tmp/explore-test --fixture /path/to/public-fixture.json （輸出必須不存在）。
- 目前每次排程成功即部署，未做內容差異跳過；公開 repository 標準 GitHub hosted runner 原則上無額外使用費，仍受平台限制。
