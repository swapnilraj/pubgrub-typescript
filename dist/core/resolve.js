import { intersect, normalize, union } from "../semver/range.js";
import { getAssignment, getIncompatibility } from "./state.js";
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
    let count = 0;
    for (const term of incompatibility.terms) {
        const assignment = getAssignment(state, term.pkg);
        if (assignment && assignment.dl === level) {
            count += 1;
        }
    }
    return count;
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
        merged.push({ pkg, range, positive: true });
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
export function resolveConflict(state, conflict) {
    let current = simplifyIncompatibility(conflict);
    while (true) {
        const match = findMostRecentTerm(state, current);
        if (!match) {
            return { incompatibility: current, backjumpLevel: -1 };
        }
        const assignment = state.solution[match.assignmentIndex];
        const decisionLevel = assignment.dl;
        if (decisionLevel === 0) {
            return { incompatibility: current, backjumpLevel: -1 };
        }
        const countAtLevel = countDecisionLevel(state, current, decisionLevel);
        if (assignment.decision && countAtLevel <= 1) {
            const backjumpLevel = computeBackjumpLevel(state, current, decisionLevel);
            return { incompatibility: simplifyIncompatibility(current), backjumpLevel };
        }
        const cause = getIncompatibility(state, assignment.cause);
        if (!cause) {
            return { incompatibility: current, backjumpLevel: -1 };
        }
        current = combineIncompatibilities(current, cause, assignment.pkg);
        current = simplifyIncompatibility(current);
    }
}
