// Opens a page in a real (headless) Chrome browser and returns the HTML after the page's
// own JavaScript has run. Used only as a second try, for sites that build their content in
// the browser, where a plain download gives an almost empty page.
//
// Rules this file follows:
// - it identifies itself with the same honest name as the plain download (it does not pretend
//   to be a person's browser)
// - it is never used to get around a site that refused the plain download (see fetchPage.js)
// - it never throws: if Chrome is missing or crashes, it returns null and the tool carries on

// ---- Settings ----
const USER_AGENT = "Mozilla/5.0 (compatible; AEOContentEngine/1.0)";
const PAGE_TIMEOUT_MS = 20000; // give the page this long to load
const SETTLE_MS = 1500; // then wait a little for late content to appear
// Things the page does not need in order to show its text. Skipping them saves time and memory.
const SKIPPED_RESOURCES = ["image", "media", "font"];

// Only one page is rendered at a time, because Chrome uses a lot of memory.
let queue = Promise.resolve();

// True unless the browser has been switched off with USE_BROWSER=false in .env.
export function browserEnabled() {
  return process.env.USE_BROWSER !== "false";
}

// Does the real work: start Chrome, open the page, read the HTML, close Chrome.
// `isAllowedUrl` is a function that says whether a URL may be requested at all.
async function render(url, isAllowedUrl) {
  let browser;
  try {
    const puppeteer = (await import("puppeteer")).default;
    browser = await puppeteer.launch({
      headless: true,
      // These switches are needed on small Linux servers such as Render.
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
    });

    const page = await browser.newPage();
    await page.setUserAgent(USER_AGENT);

    // Look at every request the page makes: skip pictures and fonts, and refuse anything
    // that points at a private address.
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      const blocked = SKIPPED_RESOURCES.includes(request.resourceType()) || !isAllowedUrl(request.url());
      if (blocked) request.abort();
      else request.continue();
    });

    await page.goto(url, { waitUntil: "networkidle2", timeout: PAGE_TIMEOUT_MS });
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));

    return await page.content();
  } catch (err) {
    console.log(`Browser could not render ${url}: ${err.message.split("\n")[0]}`);
    return null;
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

// Renders a page and returns its HTML, or null if that was not possible.
// Calls are queued so that only one Chrome runs at a time.
export function renderPage(url, isAllowedUrl) {
  if (!browserEnabled()) return Promise.resolve(null);
  const result = queue.then(() => render(url, isAllowedUrl));
  queue = result.catch(() => {});
  return result;
}
