import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { readFileSync } from "fs";
import { componentTagger } from "lovable-tagger";

const APP_VERSION = JSON.parse(readFileSync("./package.json", "utf-8")).version;

const FALLBACK_BACKEND_URL = "https://jsglrvtlafynkdqbfyos.supabase.co";
const FALLBACK_PUBLISHABLE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpzZ2xydnRsYWZ5bmtkcWJmeW9zIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzIwMjI1NDksImV4cCI6MjA4NzU5ODU0OX0.TsULEYJiku2N04FwFVNdCj6qzrB-o3WhtUiFrtJl0Yo";
const FALLBACK_PROJECT_ID = "jsglrvtlafynkdqbfyos";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  base: "./",
  publicDir: mode === "directorate" ? false : "public",
  build: {
    outDir: mode === "directorate" ? "dist-directorate" : "dist",
    rollupOptions: {
      input: {
        ...(mode === "directorate" ? {} : { school: path.resolve(__dirname, "index.html") }),
        directorate: path.resolve(__dirname, "directorate.html"),
      },
    },
  },
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  define: {
    "import.meta.env.VITE_APP_VERSION": JSON.stringify(APP_VERSION),
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(process.env.VITE_SUPABASE_URL || FALLBACK_BACKEND_URL),
    "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(process.env.VITE_SUPABASE_PUBLISHABLE_KEY || FALLBACK_PUBLISHABLE_KEY),
    "import.meta.env.VITE_SUPABASE_PROJECT_ID": JSON.stringify(process.env.VITE_SUPABASE_PROJECT_ID || FALLBACK_PROJECT_ID),
  },
}));
