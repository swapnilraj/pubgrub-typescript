import { formatRange } from "../semver/range.js";
import type { Incompatibility, IncompatibilityId, State, Term } from "./types.js";

/**
 * Render a human-readable explanation of why resolution failed.
 * Walks back through the derivation chain to explain the causal path.
 */
export function renderExplanation(conflict: Incompatibility, state?: State): string {
  if (conflict.note) {
    return conflict.note;
  }

  if (conflict.terms.length === 0) {
    return "Unsatisfiable requirements.";
  }

  // If we don't have state to walk derivations, fall back to simple format
  if (!state) {
    return formatSimpleConflict(conflict);
  }

  // Build a derivation explanation by walking the cause chain
  return formatDerivation(conflict, state);
}

/**
 * Simple conflict format (fallback when state not available)
 */
function formatSimpleConflict(incomp: Incompatibility): string {
  const pieces = incomp.terms.map((term) => {
    const rendered = formatRange(term.range);
    return term.positive ? `${term.pkg} in ${rendered}` : `${term.pkg} not in ${rendered}`;
  });
  return `Conflict: ${pieces.join(", ")}`;
}

/**
 * Format a full derivation explanation with "Because...And...So..." structure
 */
function formatDerivation(conflict: Incompatibility, state: State): string {
  const lines: string[] = [];

  // Walk the derivation tree to build explanation
  const root = buildDerivationTree(conflict, state);

  if (!root) {
    return formatSimpleConflict(conflict);
  }

  // Format the derivation tree into a readable explanation
  formatDerivationNode(root, state, lines, 0);

  // If we didn't generate any explanation (shouldn't happen), fall back
  if (lines.length === 0) {
    return formatSimpleConflict(conflict);
  }

  return lines.join("\n");
}

interface DerivationNode {
  incomp: Incompatibility;
  left?: DerivationNode;
  right?: DerivationNode;
}

/**
 * Build a tree structure representing the derivation
 */
function buildDerivationTree(
  incomp: Incompatibility,
  state: State,
  visited = new Set<IncompatibilityId>()
): DerivationNode | null {
  if (visited.has(incomp.id)) {
    return null; // Avoid cycles
  }
  visited.add(incomp.id);

  const node: DerivationNode = { incomp };

  if (incomp.cause?.kind === "derived" && incomp.cause.parents) {
    const [leftId, rightId] = incomp.cause.parents;
    const leftIncomp = state.incompatibilityById.get(leftId);
    const rightIncomp = state.incompatibilityById.get(rightId);

    if (leftIncomp) {
      const leftNode = buildDerivationTree(leftIncomp, state, visited);
      if (leftNode) node.left = leftNode;
    }
    if (rightIncomp) {
      const rightNode = buildDerivationTree(rightIncomp, state, visited);
      if (rightNode) node.right = rightNode;
    }
  }

  return node;
}

/**
 * Format a derivation node and its children into readable text
 */
function formatDerivationNode(
  node: DerivationNode,
  state: State,
  lines: string[],
  depth: number
): void {
  const incomp = node.incomp;

  // If this is a leaf (external/dependency/unavailable), explain it
  if (!node.left || !node.right) {
    const explanation = explainIncompatibility(incomp, node.left, node.right, state);
    if (explanation) {
      if (depth === 0) {
        // At root with no derivation - try to extract context from the incomp itself
        const context = extractPackageContext(incomp, state);
        if (context) {
          lines.push("Because " + explanation + " " + context + ", version solving failed");
        } else {
          lines.push("Because " + explanation + ", version solving failed");
        }
      } else {
        lines.push("Because " + explanation);
      }
    }
    return;
  }

  // This is a derived incompatibility - explain both parents first
  formatDerivationNode(node.left, state, lines, depth + 1);
  formatDerivationNode(node.right, state, lines, depth + 1);

  // Now explain the conclusion derived from combining them
  if (depth === 0) {
    // At the root - provide a conclusion that references what we learned
    const conclusion = formatFinalConclusion(incomp, node.left.incomp, node.right.incomp);
    lines.push("So, " + conclusion);
  } else {
    const explanation = explainIncompatibility(incomp, node.left, node.right, state);
    if (explanation) {
      lines.push("And because " + explanation);
    }
  }
}

/**
 * Extract package context from an incompatibility by recursively looking at the derivation tree
 */
function extractPackageContext(incomp: Incompatibility, state: State): string | null {
  const allPkgs = new Set<string>();

  // Recursively collect all non-root packages from this incomp and its derivation chain
  function collectPackages(inc: Incompatibility, visited: Set<number>) {
    if (visited.has(inc.id)) return;
    visited.add(inc.id);

    // Add packages from this incomp's terms
    inc.terms.filter(t => t.pkg !== "app").forEach(t => allPkgs.add(t.pkg));

    // Recursively visit parents
    if (inc.cause?.kind === "derived" && inc.cause.parents) {
      const [leftId, rightId] = inc.cause.parents;
      const left = state.incompatibilityById.get(leftId);
      const right = state.incompatibilityById.get(rightId);

      if (left) collectPackages(left, visited);
      if (right) collectPackages(right, visited);
    }
  }

  collectPackages(incomp, new Set());

  if (allPkgs.size > 0) {
    const pkgList = Array.from(allPkgs);
    if (pkgList.length === 1) {
      return `which depends on ${pkgList[0]}`;
    }
    if (pkgList.length === 2) {
      return `which depends on ${pkgList[0]} and ${pkgList[1]}`;
    }
    // Multiple packages
    const last = pkgList[pkgList.length - 1];
    const rest = pkgList.slice(0, -1).join(", ");
    return `which depends on ${rest}, and ${last}`;
  }

  return null;
}

/**
 * Format the final conclusion by extracting meaningful context from parent incompatibilities
 */
function formatFinalConclusion(
  result: Incompatibility,
  left: Incompatibility,
  right: Incompatibility
): string {
  // Collect all non-root packages mentioned in the parents
  const involvedPackages = new Set<string>();

  for (const term of [...left.terms, ...right.terms]) {
    if (term.pkg !== "app") {
      involvedPackages.add(term.pkg);
    }
  }

  // If we have context about involved packages, use it
  if (involvedPackages.size > 0) {
    const pkgList = Array.from(involvedPackages);

    if (pkgList.length === 1) {
      return `because app depends on ${pkgList[0]}, version solving failed`;
    }

    if (pkgList.length === 2) {
      return `because app depends on both ${pkgList[0]} and ${pkgList[1]}, version solving failed`;
    }

    // Multiple packages
    const last = pkgList[pkgList.length - 1];
    const rest = pkgList.slice(0, -1).join(", ");
    return `because app depends on ${rest}, and ${last}, version solving failed`;
  }

  // Fallback to showing the result terms
  return `because ${formatTermList(result.terms)}, version solving failed`;
}

/**
 * Explain a single incompatibility in natural language
 */
function explainIncompatibility(
  incomp: Incompatibility,
  left: DerivationNode | undefined,
  right: DerivationNode | undefined,
  _state: State
): string {
  // Check the cause kind
  if (!incomp.cause || incomp.cause.kind === "external") {
    // Root requirement
    return formatRootRequirement(incomp);
  }

  if (incomp.cause.kind === "dependency") {
    return formatDependency(incomp);
  }

  if (incomp.cause.kind === "unavailable") {
    return formatUnavailable(incomp);
  }

  if (incomp.cause.kind === "derived" && left && right) {
    return formatDerived(incomp, left.incomp, right.incomp);
  }

  // Fallback
  return formatTermList(incomp.terms);
}

/**
 * Format root requirement explanation
 */
function formatRootRequirement(incomp: Incompatibility): string {
  if (incomp.terms.length === 1) {
    const term = incomp.terms[0];
    if (term.positive) {
      return `${term.pkg} ${formatRange(term.range)} is required`;
    } else {
      return `${term.pkg} must not be in ${formatRange(term.range)}`;
    }
  }

  if (incomp.terms.length === 2) {
    const [t1, t2] = incomp.terms;
    if (t1.pkg === "app" || t2.pkg === "app") {
      const other = t1.pkg === "app" ? t2 : t1;

      if (!other.positive) {
        return `app depends on ${other.pkg} ${formatRange(other.range)}`;
      }
    }
  }

  return formatTermList(incomp.terms) + ", version solving failed";
}

/**
 * Format dependency incompatibility
 */
function formatDependency(incomp: Incompatibility): string {
  // Dependency incompatibilities have form: {pkg@version, ¬dep@range}
  // Meaning: "pkg@version depends on dep@range"

  if (incomp.terms.length !== 2) {
    return formatTermList(incomp.terms);
  }

  const posTerm = incomp.terms.find((t) => t.positive);
  const negTerm = incomp.terms.find((t) => !t.positive);

  if (!posTerm || !negTerm) {
    return formatTermList(incomp.terms);
  }

  const pkgRange = formatRange(posTerm.range);
  const depRange = formatRange(negTerm.range);

  return `${posTerm.pkg} ${pkgRange} depends on ${negTerm.pkg} ${depRange}`;
}

/**
 * Format unavailable version explanation
 */
function formatUnavailable(incomp: Incompatibility): string {
  if (incomp.terms.length === 1) {
    const term = incomp.terms[0];
    if (term.positive) {
      return `no versions of ${term.pkg} match ${formatRange(term.range)}`;
    }
  }
  return formatTermList(incomp.terms);
}

/**
 * Format derived incompatibility from two parents
 */
function formatDerived(
  result: Incompatibility,
  _left: Incompatibility,
  _right: Incompatibility
): string {
  // This is complex - for now, just describe what packages are involved
  const packages = new Set<string>();
  result.terms.forEach((t) => packages.add(t.pkg));

  if (packages.size === 0) {
    return "version solving failed";
  }

  if (packages.size === 1) {
    const pkg = Array.from(packages)[0];
    return `${pkg} has no viable version`;
  }

  return formatTermList(result.terms) + " are incompatible";
}

/**
 * Format a list of terms as a readable string
 */
function formatTermList(terms: Term[]): string {
  if (terms.length === 0) {
    return "no requirements";
  }

  const pieces = terms.map((term) => {
    const range = formatRange(term.range);
    if (term.positive) {
      return `${term.pkg} ${range}`;
    } else {
      return `not ${term.pkg} ${range}`;
    }
  });

  if (pieces.length === 1) {
    return pieces[0];
  }

  if (pieces.length === 2) {
    return `${pieces[0]} and ${pieces[1]}`;
  }

  return pieces.slice(0, -1).join(", ") + ", and " + pieces[pieces.length - 1];
}
