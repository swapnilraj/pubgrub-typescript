import { contains, fromVersions, intersect, isEmpty, normalize, rangesEqual, subtract } from "../semver/range.js";
import { currentDecisionLevel, getAssignment, getAvailableVersions, getCurrentRange, pushAssignment, } from "./state.js";
import { debugLog } from "./debug.js";
function analyzeTerm(state, term) {
    const current = getCurrentRange(state, term.pkg);
    const assignment = getAssignment(state, term.pkg);
    const versions = getAvailableVersions(state, term.pkg) ?? [];
    if (!current || !assignment) {
        if (term.positive) {
            // Package not yet constrained: literal considered false, so clause is safe for now.
            return { status: "false" };
        }
        const required = normalize(term.range);
        if (versions.length > 0) {
            const feasible = versions.filter((version) => contains(required, version));
            if (feasible.length === 0) {
                debugLog("PROPAGATE", "Negative literal trivially true (no available versions)", term.pkg, term.range);
                return { status: "true" };
            }
            return { status: "candidate", range: fromVersions(feasible), existing: false };
        }
        return { status: "candidate", range: required, existing: false };
    }
    if (term.positive) {
        if (versions.length === 0) {
            const overlap = intersect(current, term.range);
            if (isEmpty(overlap)) {
                return { status: "false" };
            }
            if (rangesEqual(overlap, current)) {
                return { status: "true" };
            }
            const remainder = subtract(current, term.range);
            if (isEmpty(remainder)) {
                debugLog("PROPAGATE", "Positive literal cannot be falsified", term.pkg, current, term.range);
                return { status: "conflict", range: [] };
            }
            return { status: "candidate", range: remainder, existing: true };
        }
        const domainVersions = versions.filter((version) => contains(current, version));
        const overlapVersions = domainVersions.filter((version) => contains(term.range, version));
        if (overlapVersions.length === 0) {
            return { status: "false" };
        }
        if (overlapVersions.length === domainVersions.length) {
            return { status: "true" };
        }
        const remainderVersions = domainVersions.filter((version) => !contains(term.range, version));
        if (remainderVersions.length === 0) {
            debugLog("PROPAGATE", "Positive literal cannot be falsified", term.pkg, current, term.range);
            return { status: "conflict", range: [] };
        }
        return {
            status: "candidate",
            range: fromVersions(remainderVersions),
            existing: true,
        };
    }
    if (versions.length === 0) {
        const overlap = intersect(current, term.range);
        if (isEmpty(overlap)) {
            return { status: "true" };
        }
        if (rangesEqual(overlap, current)) {
            return { status: "false" };
        }
        return { status: "candidate", range: overlap, existing: true };
    }
    const domainVersions = versions.filter((version) => contains(current, version));
    const overlapVersions = domainVersions.filter((version) => contains(term.range, version));
    if (overlapVersions.length === 0) {
        return { status: "true" };
    }
    if (overlapVersions.length === domainVersions.length) {
        return { status: "false" };
    }
    if (overlapVersions.length === 0) {
        return { status: "false" };
    }
    return {
        status: "candidate",
        range: fromVersions(overlapVersions),
        existing: true,
    };
}
function analyzeIncompatibility(state, incompatibility) {
    let candidate = null;
    let trueCount = 0;
    for (const term of incompatibility.terms) {
        const analysis = analyzeTerm(state, term);
        switch (analysis.status) {
            case "true":
                trueCount += 1;
                continue;
            case "false":
                // Clause already safe because this literal is false.
                return { kind: "none" };
            case "conflict":
                debugLog("PROPAGATE", "Conflict term", incompatibility.id, term.pkg);
                return { kind: "conflict" };
            case "unknown":
                return { kind: "none" };
            case "candidate":
                if (candidate) {
                    return { kind: "none" };
                }
                candidate = {
                    term,
                    range: normalize(analysis.range ?? []),
                    existing: analysis.existing ?? false,
                };
                break;
            default:
                return { kind: "none" };
        }
    }
    if (!candidate) {
        if (trueCount === incompatibility.terms.length) {
            debugLog("PROPAGATE", "All literals true -> conflict", incompatibility.id);
            return { kind: "conflict" };
        }
        return { kind: "none" };
    }
    return {
        kind: "deduction",
        term: candidate.term,
        range: candidate.range,
        existing: candidate.existing,
    };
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
                    debugLog("PROPAGATE", "Conflict detected", incompatibility.id);
                    return { conflict: incompatibility, derived };
                }
                const term = analysis.term;
                const range = analysis.range;
                if (!term || !range) {
                    continue;
                }
                if (isEmpty(range)) {
                    debugLog("PROPAGATE", "Empty range deduction -> conflict", incompatibility.id);
                    return { conflict: incompatibility, derived };
                }
                const current = getCurrentRange(state, term.pkg);
                if (analysis.existing && current && rangesEqual(current, range)) {
                    continue;
                }
                progress = true;
                pushAssignment(state, {
                    pkg: term.pkg,
                    range,
                    decision: false,
                    dl: currentDecisionLevel(state),
                    cause: incompatibility.id,
                });
                derived.push({ pkg: term.pkg, range, incompatibility });
                debugLog("PROPAGATE", "Derived", term.pkg, range, "from", incompatibility.id);
                break;
            }
            if (progress) {
                break;
            }
        }
    }
    return { conflict: null, derived };
}
