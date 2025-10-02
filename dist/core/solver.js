import { contains, getSingletonVersion, normalize, toSingletonRange } from "../semver/range.js";
import { advanceDecisionLevel, createEmptyState, materializeSolution, popAssignmentsAboveLevel, pushAssignment, registerIncompatibility, seedRootIncompatibilities, } from "./state.js";
import { chooseDecision, ensureAvailableVersions } from "./decisions.js";
import { propagate } from "./propagation.js";
import { resolveConflict } from "./resolve.js";
import { renderExplanation } from "./explain.js";
async function activateDecision(state, decision, context, provider) {
    const dependencies = await provider.dependenciesOf(decision.pkg, decision.version, context ?? {});
    for (const [dep, depRange] of Object.entries(dependencies)) {
        const normalized = normalize(depRange);
        const incompatibility = {
            id: 0,
            terms: [
                { pkg: decision.pkg, range: toSingletonRange(decision.version), positive: true },
                { pkg: dep, range: normalized, positive: false },
            ],
            cause: { kind: "dependency" },
        };
        registerIncompatibility(state, incompatibility);
        const versions = await ensureAvailableVersions(state, provider, dep);
        const satisfiable = versions.filter((version) => contains(normalized, version));
        if (satisfiable.length === 0) {
            const unavailable = {
                id: 0,
                terms: [{ pkg: dep, range: normalized, positive: true }],
                cause: { kind: "unavailable" },
            };
            registerIncompatibility(state, unavailable);
        }
    }
}
async function activatePinnedPackages(state, activated, root, context, provider) {
    let changed = false;
    for (const [pkg, range] of state.currentRanges.entries()) {
        if (pkg === root) {
            continue;
        }
        if (activated.has(pkg)) {
            continue;
        }
        const version = getSingletonVersion(range);
        if (!version) {
            continue;
        }
        activated.add(pkg);
        changed = true;
        await activateDecision(state, { pkg, version }, context, provider);
    }
    return changed;
}
function pushRootAssignments(state, rootReqs) {
    for (const [pkg, range] of Object.entries(rootReqs)) {
        pushAssignment(state, {
            pkg,
            range: normalize(range),
            decision: false,
            dl: 0,
        });
    }
}
function stripRoot(assignments, root) {
    const result = {};
    for (const [pkg, version] of Object.entries(assignments)) {
        if (pkg === root) {
            continue;
        }
        result[pkg] = version;
    }
    return result;
}
export async function solve(request) {
    const context = request.context ?? {};
    const state = createEmptyState();
    const activated = new Set();
    seedRootIncompatibilities(state, request.root, request.rootReqs);
    pushAssignment(state, {
        pkg: request.root,
        range: toSingletonRange({ major: 0, minor: 0, patch: 0 }),
        decision: false,
        dl: 0,
    });
    activated.add(request.root);
    pushRootAssignments(state, request.rootReqs);
    let iterations = 0;
    while (true) {
        if (++iterations > 100000) {
            throw new Error("Infinite loop detected in solver");
        }
        const propagation = propagate(state);
        if (propagation.conflict) {
            const resolution = resolveConflict(state, propagation.conflict);
            const learned = registerIncompatibility(state, resolution.incompatibility);
            if (resolution.backjumpLevel < 0) {
                const explanation = renderExplanation(learned);
                const failure = {
                    kind: "unsat",
                    explanation,
                    proof: learned,
                };
                return failure;
            }
            const removed = popAssignmentsAboveLevel(state, resolution.backjumpLevel);
            for (const assignment of removed) {
                const current = state.currentRanges.get(assignment.pkg);
                if (!current || !getSingletonVersion(current)) {
                    activated.delete(assignment.pkg);
                }
            }
            continue;
        }
        const activatedNow = await activatePinnedPackages(state, activated, request.root, context, request.provider);
        if (activatedNow) {
            continue;
        }
        const decision = await chooseDecision(state, request.provider, context);
        if (decision.kind === "conflict") {
            registerIncompatibility(state, decision.incompatibility);
            continue;
        }
        if (decision.kind === "none") {
            const assignments = stripRoot(materializeSolution(state), request.root);
            const success = {
                kind: "sat",
                assignments,
            };
            return success;
        }
        const dl = advanceDecisionLevel(state);
        pushAssignment(state, {
            pkg: decision.pkg,
            range: toSingletonRange(decision.version),
            decision: true,
            dl,
        });
        activated.add(decision.pkg);
        await activateDecision(state, decision, context, request.provider);
    }
}
