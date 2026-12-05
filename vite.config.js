import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    open: true, // 啟動後自動打開瀏覽器
    proxy: {
      // 臺北市 YouBike 2.0 即時資料
      "/youbike": {
        target: "https://tcgbusfs.blob.core.windows.net",
        changeOrigin: true,
        rewrite: (path) => "/dotapp" + path,
      },
    },
  },
});
