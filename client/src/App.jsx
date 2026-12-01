// The whole page: the form, the progress strip, the generated page and the score report.
// It calls the server one pipeline step at a time, so the progress strip can move after each step.

import { useState } from "react";
import { post } from "./api.js";
import InputForm from "./components/InputForm.jsx";
import ProgressSteps from "./components/ProgressSteps.jsx";
import PagePanel from "./components/PagePanel.jsx";
import ReportPanel from "./components/ReportPanel.jsx";

// The example the form starts with, so the tool can be tried with one click.
const EXAMPLE = {
  brand: "Siolim Speciality Coffee Roasters",
  question: "Where does Siolim source its coffee beans from?",
  urls: "https://www.siolim.coffee/pages/farms\nhttps://www.siolim.coffee/pages/about",
  pasted: {}, // text pasted by hand for a URL the tool cannot read: { url: text }
};

const IDLE = { fetch: "idle", extract: "idle", write: "idle", build: "idle", check: "idle" };

export default function App() {
  const [form, setForm] = useState(EXAMPLE);
  const [status, setStatus] = useState(IDLE); // where each step is: idle, running, done or error
  const [result, setResult] = useState(null); // everything the run has produced so far
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [rechecking, setRechecking] = useState(false);

  // Runs the five steps in order. If one fails, it is marked red and the run stops.
  async function generate() {
    const brand = form.brand.trim();
    const question = form.question.trim();
    const urls = form.urls.split("\n").map((line) => line.trim()).filter(Boolean);

    if (!brand || !question || urls.length === 0) {
      setError("Please fill in the brand, the buyer question and at least one source URL.");
      return;
    }
    if (urls.length > 4) {
      setError("Please use at most 4 source URLs.");
      return;
    }

    setError("");
    setResult(null);
    setBusy(true);

    let current = "fetch"; // the step that is running, so we know which one to mark red on an error
    let steps = { ...IDLE };
    const mark = (step, value) => {
      steps = { ...steps, [step]: value };
      setStatus(steps);
    };

    try {
      mark("fetch", "running");
      const { sources } = await post("/api/fetch", { urls, pasted: form.pasted });
      let run = { brand, question, sources };
      setResult(run);
      if (!sources.some((source) => source.ok)) {
        throw new Error("None of the source pages could be read. See the reason next to each one below; you can paste a page's text in the form and try again.");
      }
      mark("fetch", "done");

      current = "extract";
      mark("extract", "running");
      const { facts, dropped } = await post("/api/extract", { brand, question, sources });
      run = { ...run, facts, dropped };
      setResult(run);
      mark("extract", "done");

      current = "write";
      mark("write", "running");
      const { page } = await post("/api/write", { brand, question, facts, sources });
      run = { ...run, page };
      setResult(run);
      mark("write", "done");

      current = "build";
      mark("build", "running");
      const { report, ...built } = await post("/api/build", { brand, question, sources, facts, page });
      mark("build", "done");
      mark("check", "done"); // the server builds and checks in the same call
      setResult({ ...run, built, report });
    } catch (err) {
      mark(current, "error");
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // Runs only the checker again on the page already on screen. No AI call.
  // Used after changing a rule in rules.js.
  async function recheck() {
    setRechecking(true);
    setError("");
    try {
      const { report } = await post("/api/check", {
        brand: result.brand,
        question: result.question,
        html: result.built.checkHtml, // the copy of the page that keeps the fact ids
        facts: result.facts,
      });
      setResult({ ...result, report });
    } catch (err) {
      setError(err.message);
    } finally {
      setRechecking(false);
    }
  }

  // URLs from the last run that could not be read; the form opens a paste box for each.
  const failedUrls = result ? result.sources.filter((source) => !source.ok).map((source) => source.url) : [];

  return (
    <div className="app">
      <header className="top">
        <h1>AEO Content Engine</h1>
        <p>
          Turns a brand, a buyer question and a few source URLs into a page an answer engine can cite.
          <strong> AI writes, code judges.</strong>
        </p>
      </header>

      <InputForm form={form} onChange={setForm} onGenerate={generate} busy={busy} failedUrls={failedUrls} />

      <ProgressSteps status={status} />

      {error && <div className="error-banner" role="alert">{error}</div>}

      {result && (
        <main className="results">
          {result.built ? (
            <PagePanel result={result} />
          ) : (
            <section className="card panel placeholder">The page will appear here when the steps finish.</section>
          )}
          <ReportPanel result={result} onRecheck={recheck} rechecking={rechecking} />
        </main>
      )}
    </div>
  );
}
