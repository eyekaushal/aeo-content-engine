// The strip that shows the five pipeline steps and where the run is.

export const STEPS = [
  { key: "fetch", label: "Fetch", who: "code" },
  { key: "extract", label: "Extract", who: "AI" },
  { key: "write", label: "Write", who: "AI" },
  { key: "build", label: "Build", who: "code" },
  { key: "check", label: "Check", who: "code" },
];

// The mark shown in front of each step.
const MARKS = { idle: "○", running: "…", done: "✓", error: "✕" };

// `status` is an object like { fetch: "done", extract: "running", write: "idle", … }
export default function ProgressSteps({ status }) {
  return (
    <ol className="steps">
      {STEPS.map((step, i) => (
        <li key={step.key} className={`step ${status[step.key]}`}>
          <span className="mark">{MARKS[status[step.key]]}</span>
          <span>{i + 1}. {step.label}</span>
          <small>{step.who}</small>
        </li>
      ))}
    </ol>
  );
}
