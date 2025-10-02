import { formatRange } from "../semver/range.js";
import type { Incompatibility } from "./types.js";

export function renderExplanation(conflict: Incompatibility): string {
  if (conflict.note) {
    return conflict.note;
  }

  if (conflict.terms.length === 0) {
    return "Unsatisfiable requirements.";
  }

  const pieces = conflict.terms.map((term) => {
    const rendered = formatRange(term.range);
    return term.positive ? `${term.pkg} in ${rendered}` : `${term.pkg} not in ${rendered}`;
  });

  return `Conflict: ${pieces.join(", ")}`;
}
