// The left side: the generated page, with tabs and the Copy / Download buttons.

import { useState } from "react";
import { copyText, downloadFile, reportAsMarkdown } from "../files.js";

const TABS = ["Preview", "HTML", "Markdown", "JSON-LD"];

// Makes the HTML shown in the preview. It uses the server's "check" copy of the page,
// in which every sentence is wrapped in <span id="s1">, <span id="s2">…
// - links open in a new tab
// - the sentences the checker flagged get a yellow highlight
// The downloaded file is the clean copy; this is only for the preview.
function previewHtml(checkHtml, flagged) {
  const ids = flagged.map((item) => `#${item.id}`).join(", ");
  const highlight = ids ? `<style>${ids} { background: #ffe9a8; }</style>` : "";
  return checkHtml.replace("<head>", `<head><base target="_blank">${highlight}`);
}

export default function PagePanel({ result }) {
  const [tab, setTab] = useState("Preview");
  const [copied, setCopied] = useState(false);

  const { built, report } = result;
  const jsonLdText = JSON.stringify(built.jsonLd, null, 2);

  // The text behind each tab. Copy on the Preview tab copies the HTML.
  const textByTab = {
    Preview: built.html,
    HTML: built.html,
    Markdown: built.markdown,
    "JSON-LD": jsonLdText,
  };

  async function copy() {
    const ok = await copyText(textByTab[tab]);
    setCopied(ok);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <section className="card panel">
      <div className="panel-bar">
        <div className="tabs">
          {TABS.map((name) => (
            <button key={name} className={name === tab ? "tab active" : "tab"} onClick={() => setTab(name)}>
              {name}
            </button>
          ))}
        </div>
        <button onClick={copy}>{copied ? "Copied" : `Copy ${tab === "Preview" ? "HTML" : tab}`}</button>
      </div>

      {tab === "Preview" ? (
        <iframe
          className="preview"
          title="Page preview"
          sandbox="allow-popups"
          srcDoc={previewHtml(built.checkHtml, report.flagged)}
        />
      ) : (
        <pre className="code">{textByTab[tab]}</pre>
      )}

      <div className="downloads">
        <span>Download:</span>
        <button onClick={() => downloadFile(`${built.slug}.html`, built.html, "text/html")}>HTML</button>
        <button onClick={() => downloadFile(`${built.slug}.md`, built.markdown, "text/markdown")}>Markdown</button>
        <button onClick={() => downloadFile(`${built.slug}-report.md`, reportAsMarkdown(result), "text/markdown")}>Report</button>
      </div>
    </section>
  );
}
