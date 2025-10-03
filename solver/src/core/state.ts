import type {
  Assignment,
  Incompatibility,
  IncompatibilityId,
  PackageName,
  SemVer,
  State,
  Term,
  VersionRange,
} from "./types.js";
import { normalize, toSingletonRange } from "../semver/range.js";

function cloneRange(range: VersionRange): VersionRange {
  return range.map((interval) => ({
    lower: { v: { ...interval.lower.v }, inclusive: interval.lower.inclusive },
    upper: { v: { ...interval.upper.v }, inclusive: interval.upper.inclusive },
  }));
}

function rangesEqual(a?: VersionRange, b?: VersionRange): boolean {
  if (!a && !b) {
    return true;
  }

  if (!a || !b) {
    return false;
  }

  if (a.length !== b.length) {
    return false;
  }

  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];
    if (
      left.lower.inclusive !== right.lower.inclusive ||
      left.upper.inclusive !== right.upper.inclusive ||
      left.lower.v.major !== right.lower.v.major ||
      left.lower.v.minor !== right.lower.v.minor ||
      left.lower.v.patch !== right.lower.v.patch ||
      left.upper.v.major !== right.upper.v.major ||
      left.upper.v.minor !== right.upper.v.minor ||
      left.upper.v.patch !== right.upper.v.patch
    ) {
      return false;
    }
  }

  return true;
}

export function createEmptyState(): State {
  return {
    solution: [],
    incompatibilities: new Map(),
    incompatibilityById: new Map(),
    assignmentIndex: new Map(),
    currentRanges: new Map(),
    availableVersions: new Map(),
    packageSources: new Map(),
    nextIncompatibilityId: 1,
    currentDL: 0,
  };
}

export function currentDecisionLevel(state: State): number {
  return state.currentDL;
}

export function advanceDecisionLevel(state: State): number {
  state.currentDL += 1;
  return state.currentDL;
}

export function getAssignment(state: State, pkg: PackageName): Assignment | undefined {
  const idx = state.assignmentIndex.get(pkg);
  return idx === undefined ? undefined : state.solution[idx];
}

export function getCurrentRange(state: State, pkg: PackageName): VersionRange | undefined {
  const range = state.currentRanges.get(pkg);
  return range ? cloneRange(range) : undefined;
}

export function pushAssignment(state: State, assignment: Assignment): void {
  const current = state.currentRanges.get(assignment.pkg);
  const normalized = normalize(assignment.range);
  const clone: Assignment = {
    ...assignment,
    range: cloneRange(normalized),
    previous: current ? cloneRange(current) : undefined,
  };

  if (!current || !rangesEqual(current, normalized)) {
    state.currentRanges.set(assignment.pkg, cloneRange(normalized));
  }

  if (assignment.source) {
    state.packageSources.set(assignment.pkg, assignment.source);
  }

  state.solution.push(clone);
  state.assignmentIndex.set(assignment.pkg, state.solution.length - 1);
}

export function popAssignmentsAboveLevel(state: State, targetDL: number): Assignment[] {
  const removed: Assignment[] = [];

  while (state.solution.length > 0) {
    const last = state.solution[state.solution.length - 1];
    if (last.dl <= targetDL) {
      break;
    }

    state.solution.pop();
    removed.push(last);

    if (last.previous) {
      state.currentRanges.set(last.pkg, cloneRange(last.previous));
    } else {
      state.currentRanges.delete(last.pkg);
    }

    if (last.source) {
      let restoredSource: string | undefined;
      for (let i = state.solution.length - 1; i >= 0; i -= 1) {
        const candidate = state.solution[i];
        if (candidate.pkg === last.pkg && candidate.source) {
          restoredSource = candidate.source;
          break;
        }
      }
      if (restoredSource) {
        state.packageSources.set(last.pkg, restoredSource);
      } else {
        state.packageSources.delete(last.pkg);
      }
    }

    // Update assignment index to previous occurrence if any.
    let previousIndex: number | undefined;
    for (let i = state.solution.length - 1; i >= 0; i -= 1) {
      if (state.solution[i].pkg === last.pkg) {
        previousIndex = i;
        break;
      }
    }

    if (previousIndex !== undefined) {
      state.assignmentIndex.set(last.pkg, previousIndex);
      const restored = state.solution[previousIndex];
      state.currentRanges.set(last.pkg, cloneRange(restored.range));
      if (restored.source) {
        state.packageSources.set(last.pkg, restored.source);
      }
    } else {
      state.assignmentIndex.delete(last.pkg);
      state.packageSources.delete(last.pkg);
    }
  }

  state.currentDL = targetDL;
  return removed;
}

export function recordAvailableVersions(state: State, pkg: PackageName, versions: SemVer[]): void {
  state.availableVersions.set(pkg, versions.map((v) => ({ ...v })));
}

export function getAvailableVersions(state: State, pkg: PackageName): SemVer[] | undefined {
  const versions = state.availableVersions.get(pkg);
  return versions?.map((v) => ({ ...v }));
}

export function ensureIncompatibilityBucket(state: State, pkg: PackageName): Incompatibility[] {
  let bucket = state.incompatibilities.get(pkg);
  if (!bucket) {
    bucket = [];
    state.incompatibilities.set(pkg, bucket);
  }

  return bucket;
}

function nextIncompatibilityId(state: State): IncompatibilityId {
  const id = state.nextIncompatibilityId;
  state.nextIncompatibilityId += 1;
  return id;
}

export function registerIncompatibility(state: State, incompatibility: Incompatibility): Incompatibility {
  const id = incompatibility.id !== undefined && incompatibility.id !== 0 ? incompatibility.id : nextIncompatibilityId(state);
  const registered: Incompatibility = {
    ...incompatibility,
    id,
    terms: incompatibility.terms.map((term) => ({
      pkg: term.pkg,
      range: cloneRange(normalize(term.range)),
      positive: term.positive,
    })),
  };

  const seen = new Set<PackageName>();
  for (const term of registered.terms) {
    if (seen.has(term.pkg)) {
      continue;
    }
    ensureIncompatibilityBucket(state, term.pkg).push(registered);
    seen.add(term.pkg);
  }

  state.incompatibilityById.set(registered.id, registered);
  return registered;
}

export function getIncompatibility(state: State, id: IncompatibilityId | undefined): Incompatibility | undefined {
  if (id === undefined) {
    return undefined;
  }
  return state.incompatibilityById.get(id);
}

export function seedRootIncompatibilities(
  state: State,
  root: PackageName,
  rootRequirements: Record<PackageName, VersionRange>
): void {
  const rootTerm: Term = {
    pkg: root,
    range: toSingletonRange({ major: 0, minor: 0, patch: 0 }),
    positive: true,
  };

  for (const [dep, depRange] of Object.entries(rootRequirements)) {
    const incompatibility: Incompatibility = {
      id: 0,
      terms: [
        rootTerm,
        { pkg: dep, range: cloneRange(normalize(depRange)), positive: false },
      ],
      cause: { kind: "external" },
      note: `Root requires ${dep}`,
    };
    registerIncompatibility(state, incompatibility);
  }
}

export function materializeSolution(state: State): Record<PackageName, SemVer> {
  const result: Record<PackageName, SemVer> = {};
  for (const [pkg, range] of state.currentRanges.entries()) {
    if (range.length === 1) {
      const interval = range[0];
      if (
        interval.lower.inclusive &&
        interval.upper.inclusive &&
        interval.lower.v.major === interval.upper.v.major &&
        interval.lower.v.minor === interval.upper.v.minor &&
        interval.lower.v.patch === interval.upper.v.patch
      ) {
        result[pkg] = { ...interval.lower.v };
      }
    }
  }

  return result;
}
