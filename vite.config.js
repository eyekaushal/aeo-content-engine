// Settings for Vite, the tool that builds the React frontend.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  root: "client", // the frontend lives in the client/ folder; the built files go to client/dist
  plugins: [react()],
  server: {
    // Only used by "npm run client": sends /api calls on to the Express server.
    proxy: { "/api": "http://localhost:3000" },
  },
});
