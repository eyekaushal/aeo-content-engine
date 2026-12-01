// Tests for the fetch step that need no internet: reading embedded data, cleaning HTML,
// and using text pasted by hand. Run with:  npm test

import test from "node:test";
import assert from "node:assert/strict";
import { cleanHtml, embeddedData, fetchPage, checkUrl } from "../server/fetchPage.js";

// A page like the ones a JavaScript storefront sends: almost no visible text,
// but the products are inside a JSON block.
const STOREFRONT_HTML = `<html><head><title>Odd Shop</title>
<script type="application/json" id="__DATA__">
{"store": {"name": "Odd Shop", "id": 991, "contact_email": "owner@example.com", "store_logo": "https://cdn.example.com/logo.png"},
 "products": [
   {"id": 1, "uuid": "ab-12", "name": "Rose Water", "selling_price": 299, "image": "https://cdn.example.com/a.png", "description": "<p>Steam-distilled <b>rose</b> water.</p>"},
   {"id": 2, "uuid": "cd-34", "name": "Neem Comb", "selling_price": 299, "slug": "neem-comb"}
 ],
 "language": {"ADD": "Add to cart", "BAG": "Cart"}}
</script></head>
<body><nav>Menu</nav><div id="app">Loading</div></body></html>`;

test("embedded data: products are read, with each price on the same line as its product", () => {
  const data = embeddedData(STOREFRONT_HTML);
  assert.match(data, /name: Rose Water; selling price: 299; description: Steam-distilled rose water\./);
  // Two products have the same price. Each must keep its own; the second must not lose it.
  assert.match(data, /name: Neem Comb; selling price: 299/);
});

test("embedded data: ids, links, emails and interface labels are left out", () => {
  const data = embeddedData(STOREFRONT_HTML);
  for (const junk of ["991", "ab-12", "cdn.example.com", "owner@example.com", "neem-comb", "Add to cart"]) {
    assert.ok(!data.includes(junk), `should not contain ${junk}`);
  }
});

test("embedded data: a page with no JSON block, or broken JSON, gives nothing and does not crash", () => {
  assert.equal(embeddedData("<html><body><p>Hello</p></body></html>"), "");
  assert.equal(embeddedData('<script type="application/json">{broken</script>'), "");
});

test("cleanHtml: keeps the title and visible text, drops menus and scripts", () => {
  const page = cleanHtml("<html><head><title>T</title></head><body><nav>Menu</nav><main><h1>Hello</h1><p>One <b>two</b>.</p><script>x()</script></main><footer>F</footer></body></html>");
  assert.deepEqual(page, { title: "T", text: "Hello\nOne two." });
});

test("pasted text is used instead of downloading, and says so", async () => {
  const text = "Assagao Blend is an espresso blend of Arabica and Robusta.\n\n   A 250 g bag costs Rs. 980 and ships within two days of roasting.  ";
  const source = await fetchPage("https://example.com/assagao", text);
  assert.equal(source.ok, true);
  assert.equal(source.how, "text pasted by you");
  assert.equal(source.url, "https://example.com/assagao"); // the URL is still the source
  assert.match(source.text, /^Assagao Blend is an espresso blend of Arabica and Robusta\.\nA 250 g bag costs Rs\. 980/);
});

test("pasted text that is too short, or a bad URL, is refused with a plain message", async () => {
  assert.match((await fetchPage("https://example.com/x", "too short")).error, /too short/);
  assert.match((await fetchPage("not a url", "x".repeat(500))).error, /not a valid URL/);
  assert.equal(checkUrl("http://localhost:3000/"), "Private or local addresses are not allowed.");
});
