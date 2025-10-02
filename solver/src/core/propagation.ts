import { complement, contains, intersect, isEmpty, normalize, rangesEqual } from "../semver/range.js";
import type {
  Incompatibility,
  PackageName,
  State,
  Term,
  VersionRange,
} from "./types.js";
import {
  currentDecisionLevel,
  getAssignment,
  getAvailableVersions,
  getCurrentRange,
  pushAssignment,
} from "./state.js";
import { debugLog } from "./debug.js";

interface Deduction {
  pkg: PackageName;
  range: VersionRange;
  incompatibility: Incompatibility;
}

interface AnalysisCandidate {
  term: Term;
  range: VersionRange;
  existing: boolean;
}

interface AnalysisResult {
  kind: "none" | "conflict" | "deduction";
  incompatibility: Incompatibility;
  candidate?: AnalysisCandidate;
}

function analyzeTerm(state: State, term: Term): {
  status: "satisfied" | "conflict" | "candidate" | "unknown" | "contradicted";
  range?: VersionRange;
  existing?: boolean;
} {
  const current = getCurrentRange(state, term.pkg);
  const assignment = getAssignment(state, term.pkg);

  if (!current || !assignment) {
    const knownVersions = getAvailableVersions(state, term.pkg);
    if (!knownVersions || knownVersions.length === 0) {
      return { status: "unknown" };
    }

    if (term.positive) {
      // Positive term when unassigned: check if we can avoid term.range
      const allowed = complement(term.range, knownVersions);
      if (isEmpty(allowed)) {
        // No versions avoid term.range - any assignment will satisfy this term
        // Treat as conflict: this term can't be avoided
        return { status: "conflict", range: [] };
      }

      // Can avoid by choosing from allowed set
      return { status: "candidate", range: allowed, existing: false };
    }

    // Negative term when unassigned: check if we can be IN term.range
    const normalized = normalize(term.range);
    if (isEmpty(normalized)) {
      // Empty range - can't be in it, so ¬pkg@range is always true
      // But this is trivial, so return contradicted (term can't contribute)
      return { status: "contradicted" };
    }

    const inRange = knownVersions.filter(v => contains(normalized, v));
    if (inRange.length === 0) {
      // No versions in range - can never be IN range
      // So ¬pkg@range will always be true (satisfied)
      // But pkg is unassigned, so use "contradicted" (can't falsify)
      return { status: "contradicted" };
    }

    // Can be in range - return as candidate
    return { status: "candidate", range: normalized, existing: false };
  }

  if (term.positive) {
    // Positive term pkg@range: the term is SATISFIED if current assignment overlaps with range
    const overlap = intersect(current, term.range);

    if (isEmpty(overlap)) {
      // No overlap - current avoids term.range completely
      // Term is NOT satisfied - incompatibility not triggered by this term
      return { status: "contradicted" };
    }

    if (rangesEqual(overlap, current)) {
      // Current range is entirely within term.range
      // Term IS fully satisfied - incompatibility IS triggered
      return { status: "satisfied" };
    }

    // Partial overlap - current is partially in term.range
    // Can narrow by excluding the overlapping part
    const knownVersions = getAvailableVersions(state, term.pkg);
    if (!knownVersions || knownVersions.length === 0) {
      return { status: "unknown" };
    }

    const allowed = complement(term.range, knownVersions);
    const narrowed = intersect(current, allowed);

    if (isEmpty(narrowed)) {
      return { status: "conflict", range: [] };
    }

    return { status: "candidate", range: narrowed, existing: true };
  }

  const overlap = intersect(current, term.range);
  if (isEmpty(overlap)) {
    return { status: "satisfied" };
  }

  if (rangesEqual(overlap, current)) {
    return { status: "contradicted" };
  }

  return { status: "candidate", range: overlap, existing: true };
}

function analyzeIncompatibility(state: State, incompatibility: Incompatibility): AnalysisResult {
  let candidate: AnalysisCandidate | null = null;
  let satisfiedCount = 0;
  let conflictCount = 0;

  for (const term of incompatibility.terms) {
    const analysis = analyzeTerm(state, term);

    switch (analysis.status) {
      case "satisfied":
        satisfiedCount++;
        continue;
      case "conflict":
        // This term will unavoidably be satisfied (or unavoidably fail to be satisfied)
        // Count it separately
        conflictCount++;
        continue;
      case "contradicted":
        return { kind: "none", incompatibility };
      case "unknown":
        return { kind: "none", incompatibility };
      case "candidate":
        if (candidate) {
          return { kind: "none", incompatibility };
        }

        candidate = {
          term,
          range: normalize(analysis.range ?? []),
          existing: analysis.existing ?? false,
        };
        break;
      default:
        return { kind: "none", incompatibility };
    }
  }

  if (!candidate) {
    // No candidate means all terms are either satisfied or in conflict state
    if (satisfiedCount > 0 || conflictCount > 0) {
      // At least one term is definite - this is a real conflict
      return { kind: "conflict", incompatibility };
    }
    // No terms at all? Shouldn't happen, but treat as not relevant
    return { kind: "none", incompatibility };
  }

  return { kind: "deduction", incompatibility, candidate };
}

export interface PropagationResult {
  conflict: Incompatibility | null;
  derived: Deduction[];
}

export function propagate(state: State): PropagationResult {
  const derived: Deduction[] = [];

  let progress = true;
  while (progress) {
    progress = false;
    const visited = new Set<number>();

    for (const bucket of state.incompatibilities.values()) {
      for (const incompatibility of bucket) {
        if (visited.has(incompatibility.id)) {
          continue;
        }
        visited.add(incompatibility.id);

        const analysis = analyzeIncompatibility(state, incompatibility);
        if (analysis.kind === "none") {
          continue;
        }

        if (analysis.kind === "conflict") {
          return { conflict: incompatibility, derived };
        }

        const candidate = analysis.candidate;
        if (!candidate) {
          continue;
        }

        if (isEmpty(candidate.range)) {
          return { conflict: incompatibility, derived };
        }

        const current = getCurrentRange(state, candidate.term.pkg);
        if (current && rangesEqual(current, candidate.range)) {
          continue;
        }

        progress = true;
        pushAssignment(state, {
          pkg: candidate.term.pkg,
          range: candidate.range,
          decision: false,
          dl: currentDecisionLevel(state),
          cause: incompatibility.id,
        });

        derived.push({ pkg: candidate.term.pkg, range: candidate.range, incompatibility });
        break;
      }

      if (progress) {
        break;
      }
    }
  }

  return { conflict: null, derived };
}
