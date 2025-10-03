import { contains, fromVersions, getSingletonVersion, intersect, isEmpty, normalize, toSingletonRange, } from "../semver/range.js";
import { advanceDecisionLevel, createEmptyState, materializeSolution, popAssignmentsAboveLevel, pushAssignment, registerIncompatibility, seedRootIncompatibilities, } from "./state.js";
import { chooseDecision, ensureAvailableVersions } from "./decisions.js";
import { propagate } from "./propagation.js";
import { resolveConflict } from "./resolve.js";
import { renderExplanation } from "./explain.js";
import { debugLog } from "./debug.js";
const VALID_SOURCES = new Set(["hosted", "path", "git", "root"]);
async function activateDecision(state, decision, context, provider, overrides, root) {
    const dependencies = await provider.dependenciesOf(decision.pkg, decision.version, context ?? {});
    debugLog("ACTIVATE", `${decision.pkg}@${decision.version.major}.${decision.version.minor}.${decision.version.patch}`, `deps: ${Object.keys(dependencies).join(", ")}`);
    for (const [dep, constraint] of Object.entries(dependencies)) {
        let range = normalize(constraint.range);
        let requiredSource = constraint.source;
        const override = overrides[dep];
        if (override) {
            range = normalize(override.range);
            if (override.source) {
                requiredSource = override.source;
            }
        }
        const versions = await ensureAvailableVersions(state, provider, dep);
        const domainRange = state.currentRanges.get(dep) ?? fromVersions(versions);
        let sourceValid = !requiredSource || VALID_SOURCES.has(requiredSource);
        if (requiredSource && !sourceValid) {
            range = [];
        }
        const dependencyClause = {
            id: 0,
            terms: [
                { pkg: decision.pkg, range: toSingletonRange(decision.version), positive: true },
                { pkg: dep, range, positive: false },
            ],
            cause: { kind: "dependency" },
        };
        registerIncompatibility(state, dependencyClause);
        debugLog("ACTIVATE", `  Added dependency incompatibility for ${dep}`);
        // Handle package sources and detect mismatches
        const existingSource = state.packageSources.get(dep);
        if (requiredSource && sourceValid) {
            // This dependency explicitly specifies a source
            if (existingSource && existingSource !== requiredSource) {
                // Mismatch detected
                const mismatch = {
                    id: 0,
                    terms: [
                        { pkg: decision.pkg, range: toSingletonRange(decision.version), positive: true },
                        { pkg: dep, range: domainRange, positive: true },
                    ],
                    cause: { kind: "external" },
                    note: `Source mismatch for ${dep}: requires ${requiredSource}, but ${existingSource}`,
                };
                registerIncompatibility(state, mismatch);
                continue;
            }
            if (!existingSource) {
                state.packageSources.set(dep, requiredSource);
            }
        }
        else if (!existingSource && !requiredSource) {
            // No source specified and no existing source - set default to "hosted" for non-root packages
            if (dep !== root) {
                state.packageSources.set(dep, "hosted");
            }
        }
        else if (!requiredSource && existingSource) {
            // No source specified but there's an existing source - check if it conflicts
            // If existing source is not "hosted", this should be a mismatch
            if (existingSource !== "hosted" && existingSource !== "root") {
                const mismatch = {
                    id: 0,
                    terms: [
                        { pkg: decision.pkg, range: toSingletonRange(decision.version), positive: true },
                        { pkg: dep, range: domainRange, positive: true },
                    ],
                    cause: { kind: "external" },
                    note: `Source mismatch for ${dep}: requires hosted, but ${existingSource}`,
                };
                registerIncompatibility(state, mismatch);
                continue;
            }
        }
        const intersection = intersect(domainRange, range);
        const satisfiable = versions.filter((version) => contains(range, version));
        if (isEmpty(intersection) && satisfiable.length === 0) {
            const unavailable = {
                id: 0,
                terms: [{ pkg: dep, range, positive: true }],
                cause: { kind: "unavailable" },
            };
            registerIncompatibility(state, unavailable);
        }
    }
}
async function activatePinnedPackages(state, activated, root, context, provider, overrides) {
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
        await activateDecision(state, { pkg, version }, context, provider, overrides, root);
    }
    return changed;
}
async function pushRootAssignments(state, rootReqs, provider, rootSources, overrides) {
    for (const [pkg, range] of Object.entries(rootReqs)) {
        const versions = await ensureAvailableVersions(state, provider, pkg);
        const versionRange = versions.length > 0 ? fromVersions(versions) : null;
        const normalized = normalize(range);
        const override = overrides[pkg];
        let initialRange = versionRange ? intersect(versionRange, normalized) : normalized;
        let source = rootSources[pkg] ?? "hosted";
        if (override) {
            initialRange = versionRange ? intersect(versionRange, normalize(override.range)) : normalize(override.range);
            if (override.source) {
                source = override.source;
            }
        }
        state.packageSources.set(pkg, source);
        // Find the incompatibility that corresponds to this root requirement
        // It will have been created by seedRootIncompatibilities
        const rootIncompats = state.incompatibilities.get(pkg) ?? [];
        const rootIncompat = rootIncompats.find(i => i.cause?.kind === "external" &&
            i.terms.some(t => t.pkg === pkg && !t.positive));
        pushAssignment(state, {
            pkg,
            range: initialRange,
            decision: false,
            dl: 0,
            cause: rootIncompat?.id,
            source,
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
    const context = { ...(request.context ?? {}) };
    if (request.downgrade && context.preferNewest === undefined) {
        context.preferNewest = false;
    }
    const state = createEmptyState();
    const activated = new Set();
    const locked = request.locked ?? {};
    const rootSources = request.rootSources ?? {};
    const overrides = request.overrides ?? {};
    for (const [pkg, source] of Object.entries(rootSources)) {
        if (!VALID_SOURCES.has(source)) {
            const failure = {
                kind: "unsat",
                explanation: `Unknown source "${source}" for package ${pkg}.`,
                proof: {
                    id: 0,
                    terms: [],
                    cause: { kind: "external" },
                },
            };
            return failure;
        }
    }
    for (const [pkg, constraint] of Object.entries(overrides)) {
        if (!constraint) {
            continue;
        }
        if (constraint.source && !VALID_SOURCES.has(constraint.source)) {
            const failure = {
                kind: "unsat",
                explanation: `Unknown source "${constraint.source}" for package ${pkg}.`,
                proof: {
                    id: 0,
                    terms: [],
                    cause: { kind: "external" },
                },
            };
            return failure;
        }
    }
    for (const [pkg, lockedVersion] of Object.entries(locked)) {
        const override = overrides[pkg];
        if (!override) {
            continue;
        }
        const normalized = normalize(override.range);
        if (!contains(normalized, lockedVersion)) {
            const failure = {
                kind: "unsat",
                explanation: `Locked version ${lockedVersion.major}.${lockedVersion.minor}.${lockedVersion.patch} of ${pkg} ` +
                    `does not satisfy override constraints.`,
                proof: {
                    id: 0,
                    terms: [{ pkg, range: normalized, positive: true }],
                    cause: { kind: "external" },
                },
            };
            return failure;
        }
    }
    seedRootIncompatibilities(state, request.root, request.rootReqs);
    await ensureAvailableVersions(state, request.provider, request.root);
    for (const pkg of Object.keys(request.rootReqs)) {
        await ensureAvailableVersions(state, request.provider, pkg);
    }
    state.packageSources.set(request.root, rootSources[request.root] ?? "root");
    pushAssignment(state, {
        pkg: request.root,
        range: toSingletonRange({ major: 0, minor: 0, patch: 0 }),
        decision: false,
        dl: 0,
        source: rootSources[request.root] ?? "root",
    });
    activated.add(request.root);
    await pushRootAssignments(state, request.rootReqs, request.provider, rootSources, overrides);
    while (true) {
        // Propagate until no more deductions can be made or conflict found
        while (true) {
            const propagation = propagate(state);
            if (propagation.conflict) {
                debugLog("CONFLICT", "Detected conflict, resolving...");
                const resolution = resolveConflict(state, propagation.conflict);
                const learned = registerIncompatibility(state, resolution.incompatibility);
                debugLog("CONFLICT", `Learned incompatibility #${learned.id}, backjump to level ${resolution.backjumpLevel}`);
                if (resolution.backjumpLevel < 0) {
                    debugLog("CONFLICT", "Unsatisfiable - no solution exists");
                    const explanation = renderExplanation(learned, state);
                    const failure = {
                        kind: "unsat",
                        explanation,
                        proof: learned,
                    };
                    return failure;
                }
                const removed = popAssignmentsAboveLevel(state, resolution.backjumpLevel);
                debugLog("CONFLICT", `Removed ${removed.length} assignments, now at DL ${state.currentDL}`);
                for (const assignment of removed) {
                    const current = state.currentRanges.get(assignment.pkg);
                    if (!current || !getSingletonVersion(current)) {
                        activated.delete(assignment.pkg);
                    }
                }
                // After backjumping, continue propagating
                continue;
            }
            // Check if any packages were narrowed to singletons and need activation
            const activatedNow = await activatePinnedPackages(state, activated, request.root, context, request.provider, overrides);
            if (activatedNow) {
                // New incompatibilities were added, continue propagating
                continue;
            }
            // Propagation exhausted, break to make a decision
            break;
        }
        // All propagation done, now make a decision
        const decision = await chooseDecision(state, request.provider, context, locked, overrides);
        if (decision.kind === "conflict") {
            debugLog("DECISION", "No valid versions available, creating conflict");
            const learned = registerIncompatibility(state, decision.incompatibility);
            // This incompatibility represents an unavailable range, so it's an immediate conflict
            const resolution = resolveConflict(state, learned);
            const resolvedIncompat = registerIncompatibility(state, resolution.incompatibility);
            debugLog("DECISION", `Backjump to level ${resolution.backjumpLevel}`);
            if (resolution.backjumpLevel < 0) {
                debugLog("DECISION", "Unsatisfiable - no solution exists");
                const explanation = renderExplanation(resolvedIncompat, state);
                const failure = {
                    kind: "unsat",
                    explanation,
                    proof: resolvedIncompat,
                };
                return failure;
            }
            const removed = popAssignmentsAboveLevel(state, resolution.backjumpLevel);
            debugLog("DECISION", `Removed ${removed.length} assignments`);
            for (const assignment of removed) {
                const current = state.currentRanges.get(assignment.pkg);
                if (!current || !getSingletonVersion(current)) {
                    activated.delete(assignment.pkg);
                }
            }
            continue;
        }
        if (decision.kind === "none") {
            debugLog("DECISION", "No more decisions needed - solution found");
            const assignments = stripRoot(materializeSolution(state), request.root);
            const success = {
                kind: "sat",
                assignments,
            };
            return success;
        }
        const dl = advanceDecisionLevel(state);
        debugLog("DECISION", `Deciding ${decision.pkg}@${decision.version.major}.${decision.version.minor}.${decision.version.patch} at DL ${dl}`);
        const decisionSource = overrides[decision.pkg]?.source ?? state.packageSources.get(decision.pkg) ?? "hosted";
        pushAssignment(state, {
            pkg: decision.pkg,
            range: toSingletonRange(decision.version),
            decision: true,
            dl,
            source: decisionSource,
        });
        activated.add(decision.pkg);
        await activateDecision(state, decision, context, request.provider, overrides, request.root);
        // After making a decision and activating, go back to propagation
    }
}
