// The Express server. It will expose the API routes and serve the frontend.
// For now it only has a health check, so we can confirm the server runs.

import "dotenv/config"; // reads .env and puts the values into process.env
import express from "express";

const app = express();
const PORT = process.env.PORT || 3000;

// Lets the server read JSON sent by the frontend. The limit stops huge requests.
app.use(express.json({ limit: "1mb" }));

// Health check: a quick way to see that the server is alive
// and whether the Gemini key was found (it never shows the key itself).
app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    geminiKeyFound: Boolean(process.env.GEMINI_API_KEY),
  });
});

app.listen(PORT, () => {
  console.log(`AEO Content Engine running at http://localhost:${PORT}`);
});
