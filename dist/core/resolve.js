import { intersect, normalize, union, isEmpty } from "../semver/range.js";
import { getAssignment, getIncompatibility } from "./state.js";
import { debugLog } from "./debug.js";
function findMostRecentTerm(state, incompatibility) {
    for (let i = state.solution.length - 1; i >= 0; i -= 1) {
        const assignment = state.solution[i];
        const term = incompatibility.terms.find((candidate) => candidate.pkg === assignment.pkg);
        if (term) {
            return { term, assignmentIndex: i };
        }
    }
    return null;
}
function countDecisionLevel(state, incompatibility, level) {
    const packages = new Set();
    for (const term of incompatibility.terms) {
        const assignment = getAssignment(state, term.pkg);
        if (assignment && assignment.dl === level) {
            packages.add(term.pkg);
        }
    }
    return packages.size;
}
function computeBackjumpLevel(state, incompatibility, currentLevel) {
    let level = 0;
    for (const term of incompatibility.terms) {
        const assignment = getAssignment(state, term.pkg);
        if (!assignment) {
            continue;
        }
        if (assignment.dl === currentLevel) {
            continue;
        }
        if (assignment.dl > level) {
            level = assignment.dl;
        }
    }
    return level;
}
function mergeTerms(terms) {
    const positives = new Map();
    const negatives = new Map();
    for (const term of terms) {
        const normalized = normalize(term.range);
        if (term.positive) {
            const existing = positives.get(term.pkg);
            if (!existing) {
                positives.set(term.pkg, normalized);
            }
            else {
                positives.set(term.pkg, intersect(existing, normalized));
            }
        }
        else {
            const existing = negatives.get(term.pkg);
            if (!existing) {
                negatives.set(term.pkg, normalized);
            }
            else {
                negatives.set(term.pkg, union(existing, normalized));
            }
        }
    }
    const merged = [];
    for (const [pkg, range] of positives.entries()) {
        const negRange = negatives.get(pkg);
        if (negRange) {
            // Both positive and negative terms for same package
            // Positive says "must be in range", negative says "must not be in negRange"
            // If they don't overlap, the negative is automatically satisfied
            const overlap = intersect(range, negRange);
            if (isEmpty(overlap)) {
                // Disjoint ranges - negative term is automatically satisfied, keep only positive
                merged.push({ pkg, range, positive: true });
            }
            else {
                // Overlapping ranges - need both terms
                merged.push({ pkg, range, positive: true });
                merged.push({ pkg, range: negRange, positive: false });
            }
            // Remove from negatives so we don't add it again
            negatives.delete(pkg);
        }
        else {
            merged.push({ pkg, range, positive: true });
        }
    }
    for (const [pkg, range] of negatives.entries()) {
        merged.push({ pkg, range, positive: false });
    }
    return merged.sort((a, b) => {
        const pkgCompare = a.pkg.localeCompare(b.pkg);
        if (pkgCompare !== 0) {
            return pkgCompare;
        }
        if (a.positive === b.positive) {
            return 0;
        }
        return a.positive ? -1 : 1;
    });
}
function combineIncompatibilities(left, right, pkg) {
    const leftTerms = left.terms.filter((term) => term.pkg !== pkg);
    const rightTerms = right.terms.filter((term) => term.pkg !== pkg);
    const combined = mergeTerms([...leftTerms, ...rightTerms]);
    return {
        id: 0,
        terms: combined,
        cause: { kind: "derived", parents: [left.id, right.id] },
    };
}
function simplifyIncompatibility(incompatibility) {
    const simplified = mergeTerms(incompatibility.terms);
    return { ...incompatibility, terms: simplified };
}
function formatRange(r) {
    if (r.length === 0)
        return "∅";
    if (r.length === 1) {
        const i = r[0];
        if (i.lower.v.major === i.upper.v.major &&
            i.lower.v.minor === i.upper.v.minor &&
            i.lower.v.patch === i.upper.v.patch &&
            i.lower.inclusive && !i.upper.inclusive) {
            return `${i.lower.v.major}.${i.lower.v.minor}.${i.lower.v.patch}`;
        }
        const l = `${i.lower.inclusive ? '[' : '('}${i.lower.v.major}.${i.lower.v.minor}.${i.lower.v.patch}`;
        const u = `${i.upper.v.major}.${i.upper.v.minor}.${i.upper.v.patch}${i.upper.inclusive ? ']' : ')'}`;
        return `${l},${u}`;
    }
    return `${r.length} intervals`;
}
export function resolveConflict(state, conflict) {
    let current = simplifyIncompatibility(conflict);
    const termStr = current.terms.map(t => `${t.positive ? '' : '\u00ac'}${t.pkg}@${formatRange(t.range)}`).join(', ');
    debugLog("RESOLVE", `Starting conflict resolution with ${current.terms.length} terms: [${termStr}]`);
    while (true) {
        const match = findMostRecentTerm(state, current);
        if (!match) {
            debugLog("RESOLVE", "No matching term found - UNSAT");
            return { incompatibility: current, backjumpLevel: -1 };
        }
        const assignment = state.solution[match.assignmentIndex];
        const decisionLevel = assignment.dl;
        debugLog("RESOLVE", `Most recent term: ${assignment.pkg} at DL ${decisionLevel}, decision=${assignment.decision}, cause=${assignment.cause}`);
        if (decisionLevel === 0 && !assignment.cause) {
            // DL 0 assignment with no cause = root requirement or root package itself
            // These are immutable, so conflict is unsatisfiable
            debugLog("RESOLVE", "Conflict with root requirement - UNSAT");
            return { incompatibility: current, backjumpLevel: -1 };
        }
        const countAtLevel = countDecisionLevel(state, current, decisionLevel);
        const termsAtLevel = current.terms.filter(t => {
            const a = state.assignmentIndex.get(t.pkg);
            return a !== undefined && state.solution[a]?.dl === decisionLevel;
        }).map(t => `${t.positive ? '' : '\u00ac'}${t.pkg}`).join(', ');
        debugLog("RESOLVE", `Terms at DL ${decisionLevel}: ${countAtLevel} [${termsAtLevel}]`);
        if (assignment.decision && countAtLevel <= 1) {
            const backjumpLevel = computeBackjumpLevel(state, current, decisionLevel);
            debugLog("RESOLVE", `Found backjump point: DL ${decisionLevel} -> DL ${backjumpLevel}`);
            return { incompatibility: simplifyIncompatibility(current), backjumpLevel };
        }
        const cause = getIncompatibility(state, assignment.cause);
        if (!cause) {
            debugLog("RESOLVE", "No cause found for assignment - UNSAT");
            return { incompatibility: current, backjumpLevel: -1 };
        }
        const causeTermStr = cause.terms.map(t => `${t.positive ? '' : '\u00ac'}${t.pkg}@${formatRange(t.range)}`).join(', ');
        debugLog("RESOLVE", `Combining with cause #${cause.id}: [${causeTermStr}]`);
        current = combineIncompatibilities(current, cause, assignment.pkg);
        current = simplifyIncompatibility(current);
        const newTermStr = current.terms.map(t => `${t.positive ? '' : '\u00ac'}${t.pkg}@${formatRange(t.range)}`).join(', ');
        debugLog("RESOLVE", `After combining: [${newTermStr}]`);
    }
}
