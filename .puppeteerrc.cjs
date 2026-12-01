// Tells Puppeteer (the headless browser library) to keep its copy of Chrome inside this
// project folder. On Render, only the project folder survives from the build to the running
// app, so Chrome must live here or the app cannot find it.
const { join } = require("node:path");

module.exports = {
  cacheDirectory: join(__dirname, ".cache", "puppeteer"),
};
