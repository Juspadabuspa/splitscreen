import { defineConfig } from "vite";

// `npm run dev` serves the page. Its /api calls go to the Worker on this PC (`npm run worker`), never to the live site.
export default defineConfig({ server: { proxy: { "/api": "http://127.0.0.1:8823" } } });
