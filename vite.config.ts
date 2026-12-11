import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// base: "./" にしておくと、GitHub Pages のプロジェクトサイト
// (https://<user>.github.io/<repo>/) でもアセットのパスが壊れません。
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
});
