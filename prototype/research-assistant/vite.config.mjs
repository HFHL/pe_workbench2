import { readFileSync, readdirSync } from "node:fs";
import { defineConfig } from "vite";
import { localOriginals } from "./scripts/local-originals.mjs";
import react from "@vitejs/plugin-react";

export default defineConfig({
  build: {
    outDir: "dist/client",
  },
  worker: { format: "es" },
  optimizeDeps: {
    exclude: [
      "@extend-ai/react-xlsx",
      "@extend-ai/react-xlsx/vanilla",
      "@extend-ai/react-xlsx/internal",
    ],
    include: [
      "react",
      "react-dom",
      "react/jsx-runtime",
      "react-dom/client",
      "exceljs",
      "ssf",
      "papaparse",
      "docx-preview",
      "pdfjs-dist",
      "pdfjs-dist/web/pdf_viewer.mjs",
    ],
  },
  server: {
    host: "0.0.0.0",
    allowedHosts: ["terminal.local"],
    warmup: {
      clientFiles: ["./src/main.jsx"],
    },
  },
  plugins: [
    react(),
    localOriginals(),
    {
      name: "xlsx-notices",
      apply: "build",
      generateBundle() {
        const root = new URL(
          "./",
          import.meta.resolve("@extend-ai/react-xlsx"),
        );
        for (const name of readdirSync(root).filter((name) =>
          /\.txt$/i.test(name),
        )) {
          this.emitFile({
            type: "asset",
            fileName: "licenses/xlsx/" + name,
            source: readFileSync(new URL(name, root)),
          });
        }
      },
    },
  ],
});
