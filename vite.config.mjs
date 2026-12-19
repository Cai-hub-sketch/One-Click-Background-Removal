import { defineConfig } from "vite";

const allowedHosts = process.env.VITE_ALLOWED_HOSTS
  ?.split(",")
  .map((host) => host.trim())
  .filter(Boolean);

const apiProxy = {
  "/api": {
    target: "http://127.0.0.1:8000",
    changeOrigin: true
  }
};

export default defineConfig({
  server: {
    ...(allowedHosts?.length ? { allowedHosts } : {}),
    proxy: apiProxy
  },
  preview: {
    proxy: apiProxy
  }
});
