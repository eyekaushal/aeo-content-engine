// The form at the top: brand, buyer question and source URLs.
// Under the URLs there is one fold-out box per URL where the user can paste that page's text
// by hand. It is only needed when the tool cannot read a page (the site blocks it, or shows nothing).

export default function InputForm({ form, onChange, onGenerate, busy, failedUrls }) {
  // Updates one field of the form when the user types.
  function update(field, value) {
    onChange({ ...form, [field]: value });
  }

  // The URLs typed so far, one per line.
  const urls = form.urls.split("\n").map((line) => line.trim()).filter(Boolean).slice(0, 4);

  // Saves the pasted text for one URL.
  function updatePasted(url, text) {
    onChange({ ...form, pasted: { ...form.pasted, [url]: text } });
  }

  function submit(event) {
    event.preventDefault(); // stop the browser from reloading the page
    onGenerate();
  }

  return (
    <form className="card form" onSubmit={submit}>
      <label>
        <span>Brand</span>
        <input
          type="text"
          value={form.brand}
          onChange={(e) => update("brand", e.target.value)}
          placeholder="e.g. Siolim Speciality Coffee Roasters"
          maxLength={100}
        />
      </label>

      <label>
        <span>Buyer question</span>
        <input
          type="text"
          value={form.question}
          onChange={(e) => update("question", e.target.value)}
          placeholder="A question a real buyer would ask an AI assistant"
          maxLength={300}
        />
      </label>

      <label>
        <span>Source URLs <small>(one per line, up to 4)</small></span>
        <textarea
          rows={4}
          value={form.urls}
          onChange={(e) => update("urls", e.target.value)}
          placeholder="https://…"
        />
      </label>

      {urls.length > 0 && (
        <div className="paste-boxes">
          <span className="paste-title">
            Can't read a page? <small>Paste its text here. The URL stays as the source.</small>
          </span>
          {urls.map((url, i) => {
            const failed = failedUrls.includes(url);
            const filled = Boolean((form.pasted[url] || "").trim());
            return (
              // The box opens by itself when the last run could not read this URL.
              <details key={url} open={failed || filled}>
                <summary className={failed && !filled ? "failed" : ""}>
                  S{i + 1} · {url} {filled ? "· text pasted" : failed ? "· could not be read" : ""}
                </summary>
                <textarea
                  rows={4}
                  value={form.pasted[url] || ""}
                  onChange={(e) => updatePasted(url, e.target.value)}
                  placeholder="Open this page in your browser, select all, copy, and paste the text here."
                />
              </details>
            );
          })}
        </div>
      )}

      <div className="form-actions">
        <button type="submit" className="primary" disabled={busy}>
          {busy ? "Working…" : "Generate page"}
        </button>
      </div>
    </form>
  );
}
