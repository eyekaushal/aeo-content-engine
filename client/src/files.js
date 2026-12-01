// Helpers for the Copy and Download buttons, and for the text of the downloadable report.

// Saves text as a file on the user's computer.
export function downloadFile(fileName, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

// Copies text to the clipboard. Returns true if it worked.
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

// Builds the score report as a Markdown text file.
export function reportAsMarkdown(result) {
  const { brand, question, report, sources, facts, dropped, page } = result;
  const lines = [];

  lines.push("# Checker report", "");
  lines.push(`- Brand: ${brand}`);
  lines.push(`- Question: ${question}`);
  lines.push(`- Checked on: ${new Date().toDateString()}`);
  lines.push(`- Score: ${report.score} / ${report.maxScore}`, "");

  lines.push("## Rules", "");
  lines.push("| Rule | Lever | Result | Points | Reason |", "|---|---|---|---|---|");
  for (const rule of report.rules) {
    lines.push(`| ${rule.name} | ${rule.lever} | ${rule.pass ? "pass" : "FAIL"} | ${rule.earned}/${rule.weight} | ${rule.reason} |`);
  }

  if (report.warnings.length > 0) {
    lines.push("", "## Warnings (do not change the score)", "");
    for (const warning of report.warnings) lines.push(`- ${warning.message}`);
  }

  lines.push("", `## Unsupported claims (${report.flagged.length})`, "");
  for (const item of report.flagged) lines.push(`- "${item.text}" — ${item.reason}`);
  if (report.flagged.length === 0) lines.push("None.");

  lines.push("", "## Needs input from the brand", "");
  for (const item of page.missing) lines.push(`- ${item}`);
  if (page.missing.length === 0) lines.push("Nothing listed.");

  lines.push("", "## Sources", "");
  for (const source of sources) {
    const count = facts.filter((fact) => fact.source === source.id).length;
    lines.push(`- ${source.id} ${source.url}: ${source.ok ? `${source.how}, ${count} facts used` : `not read (${source.error})`}`);
  }

  if (dropped.length > 0) {
    lines.push("", "## Facts the code refused", "");
    for (const item of dropped) lines.push(`- ${item.fact} (${item.reason})`);
  }

  return lines.join("\n") + "\n";
}
