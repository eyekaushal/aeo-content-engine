// The right side: the score, one row per rule, warnings, unsupported claims, missing info, facts and sources.

// "12 sourcing, 5 product, 2 testimonial" — how many facts of each type were found.
function countByType(facts) {
  const counts = {};
  for (const fact of facts) counts[fact.type] = (counts[fact.type] || 0) + 1;
  return Object.entries(counts).map(([type, count]) => `${count} ${type}`).join(", ");
}

export default function ReportPanel({ result, onRecheck, rechecking }) {
  const { report, sources, facts, dropped, page } = result;

  return (
    <aside className="card panel report">
      {report && (
        <>
          <div className="score-row">
            <div>
              <div className="score">
                {report.score}<small> / {report.maxScore}</small>
              </div>
              <div className="muted">Score from rules.js</div>
            </div>
            <button onClick={onRecheck} disabled={rechecking} title="Run the checker again on this page (no AI call)">
              {rechecking ? "Checking…" : "Re-check"}
            </button>
          </div>

          <ul className="rules">
            {report.rules.map((rule) => (
              <li key={rule.name} className={rule.pass ? "rule pass" : "rule fail"}>
                <span className="mark">{rule.pass ? "✓" : "✕"}</span>
                <div>
                  <div className="rule-name">
                    <code>{rule.name}</code> <small>{rule.lever}</small>
                  </div>
                  <div className="muted">{rule.reason}</div>
                </div>
                <span className="points">{rule.earned}/{rule.weight}</span>
              </li>
            ))}
          </ul>

          {report.warnings.length > 0 && (
            <>
              <h3>Warnings <small className="muted">(do not change the score)</small></h3>
              <ul className="list notice">
                {report.warnings.map((warning) => <li key={warning.name}>{warning.message}</li>)}
              </ul>
            </>
          )}

          <h3>Unsupported claims ({report.flagged.length})</h3>
          {report.flagged.length === 0 ? (
            <p className="muted">None. Every factual sentence matches the fact it cites.</p>
          ) : (
            <ul className="list warn">
              {report.flagged.map((item) => (
                <li key={item.id}>
                  {item.text}
                  <div className="why">{item.reason}</div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {page && page.missing.length > 0 && (
        <>
          <h3>Needs input from the brand</h3>
          <p className="muted">The sources do not cover these, so the tool did not guess them.</p>
          <ul className="list">
            {page.missing.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </>
      )}

      {facts && (
        <>
          <h3>Facts extracted ({facts.length})</h3>
          <p className="muted">{countByType(facts)}</p>
        </>
      )}

      {sources && (
        <>
          <h3>Sources fetched</h3>
          <ul className="list sources">
            {sources.map((source) => {
              const count = facts ? facts.filter((fact) => fact.source === source.id).length : null;
              return (
                <li key={source.id} className={source.ok ? "" : "bad"}>
                  <strong>{source.id}</strong> {source.ok ? "✓" : "✕"}{" "}
                  <span className="url">{source.url}</span>
                  <div className="muted">
                    {source.ok
                      ? `${source.how}${count === null ? "" : ` · ${count} ${count === 1 ? "fact" : "facts"}`}`
                      : source.error}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {dropped && dropped.length > 0 && (
        <>
          <h3>Facts the code refused ({dropped.length})</h3>
          <ul className="list warn">
            {dropped.map((item) => <li key={item.fact}>{item.fact} <span className="muted">({item.reason})</span></li>)}
          </ul>
        </>
      )}
    </aside>
  );
}
