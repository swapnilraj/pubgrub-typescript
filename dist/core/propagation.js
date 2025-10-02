import { complement, contains, intersect, isEmpty, normalize, rangesEqual } from "../semver/range.js";
import { currentDecisionLevel, getAssignment, getAvailableVersions, getCurrentRange, pushAssignment, } from "./state.js";
function analyzeTerm(state, term) {
    const current = getCurrentRange(state, term.pkg);
    const assignment = getAssignment(state, term.pkg);
    if (!current || !assignment) {
        const knownVersions = getAvailableVersions(state, term.pkg);
        if (!knownVersions || knownVersions.length === 0) {
            return { status: "unknown" };
        }
        if (term.positive) {
            const allowed = complement(term.range, knownVersions);
            if (isEmpty(allowed)) {
                return { status: "conflict", range: [] };
            }
            return { status: "candidate", range: allowed, existing: false };
        }
        // Negative term: deduce package must be IN term.range (negation of negative)
        const narrowed = normalize(term.range);
        if (isEmpty(narrowed)) {
            return { status: "conflict", range: [] };
        }
        // Check if any known versions satisfy the deduced range
        const satisfiable = knownVersions.filter(v => contains(narrowed, v));
        if (satisfiable.length === 0) {
            return { status: "conflict", range: [] };
        }
        return { status: "candidate", range: narrowed, existing: false };
    }
    if (term.positive) {
        const overlap = intersect(current, term.range);
        if (isEmpty(overlap)) {
            return { status: "conflict", range: [] };
        }
        if (rangesEqual(overlap, current)) {
            return { status: "satisfied" };
        }
        return { status: "candidate", range: overlap, existing: true };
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
function analyzeIncompatibility(state, incompatibility) {
    let candidate = null;
    for (const term of incompatibility.terms) {
        const analysis = analyzeTerm(state, term);
        switch (analysis.status) {
            case "satisfied":
                continue;
            case "conflict":
                return { kind: "conflict", incompatibility };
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
        return { kind: "conflict", incompatibility };
    }
    return { kind: "deduction", incompatibility, candidate };
}
export function propagate(state) {
    const derived = [];
    let progress = true;
    while (progress) {
        progress = false;
        const visited = new Set();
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
