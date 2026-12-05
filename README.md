# NTU Commute Hub

## 第一次使用
1. 用 VS Code 打開這個 `ntu-hub` 資料夾（檔案 → 開啟資料夾）。
2. 按 Ctrl + ` 打開終端機，輸入：
   ```
   npm install
   ```
3. 再輸入：
   ```
   npm run dev
   ```
   瀏覽器會自動打開網站（http://localhost:5173）。

## 之後每次使用
打開資料夾 → 終端機輸入 `npm run dev`。按 Ctrl+C 停止。

## 檔案說明
- `src/NTUCommuteHub.jsx`：網站主程式（要修改功能改這個）
- `vite.config.js`：設定（含 YouBike 即時資料代理）
