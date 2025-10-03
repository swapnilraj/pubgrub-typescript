import { compareSemVer, equalsSemVer } from "../semver/compare.js";
import { contains, intersect, isEmpty, isSingletonRange, normalize } from "../semver/range.js";
import type {
  DependencyConstraint,
  DependencyProvider,
  Incompatibility,
  PackageName,
  ResolutionContext,
  SemVer,
  State,
  VersionRange,
} from "./types.js";
import {
  getAvailableVersions,
  getCurrentRange,
  recordAvailableVersions,
} from "./state.js";

export async function ensureAvailableVersions(
  state: State,
  provider: DependencyProvider,
  pkg: PackageName
): Promise<SemVer[]> {
  const cached = getAvailableVersions(state, pkg);
  if (cached && cached.length > 0) {
    return cached;
  }

  const versions = await provider.availableVersions(pkg);
  const sorted = [...versions].sort((a, b) => compareSemVer(b, a));
  recordAvailableVersions(state, pkg, sorted);
  return getAvailableVersions(state, pkg) ?? [];
}

export type DecisionOutcome =
  | { kind: "none" }
  | { kind: "decide"; pkg: PackageName; version: SemVer }
  | { kind: "conflict"; incompatibility: Incompatibility };

async function filterAllowedVersions(
  pkg: PackageName,
  versions: SemVer[],
  range: VersionRange,
  provider: DependencyProvider,
  ctx: ResolutionContext
): Promise<SemVer[]> {
  const allowed: SemVer[] = [];
  const normalized = normalize(range);

  for (const version of versions) {
    const candidate = { ...version };
    if (!contains(normalized, candidate)) {
      continue;
    }

    if (!ctx.allowYanked && provider.isYanked && (await provider.isYanked(pkg, candidate))) {
      continue;
    }

    if (provider.platformMarkers) {
      const ok = await provider.platformMarkers(pkg, candidate, ctx);
      if (!ok) {
        continue;
      }
    }

    allowed.push(candidate);
  }

  return allowed;
}

export async function chooseDecision(
  state: State,
  provider: DependencyProvider,
  ctx: ResolutionContext,
  locked: Record<PackageName, SemVer>,
  overrides: Partial<Record<PackageName, DependencyConstraint>>
): Promise<DecisionOutcome> {
  const packages = new Set<PackageName>();
  for (const pkg of state.currentRanges.keys()) {
    packages.add(pkg);
  }
  for (const pkg of state.incompatibilities.keys()) {
    packages.add(pkg);
  }

  const ordered = [...packages].sort((a, b) => a.localeCompare(b));

  for (const pkg of ordered) {
    let range = getCurrentRange(state, pkg);
    if (!range || isSingletonRange(range)) {
      continue;
    }

    const override = overrides[pkg];
    if (override) {
      const overrideRange = normalize(override.range);
      range = intersect(range, overrideRange);
      if (override.source) {
        state.packageSources.set(pkg, override.source);
      }
      if (isEmpty(range)) {
        const incompatibility: Incompatibility = {
          id: 0,
          terms: [{ pkg, range: overrideRange, positive: true }],
          cause: { kind: "unavailable" },
          note: `Override for ${pkg} has no compatible versions.`,
        };
        return { kind: "conflict", incompatibility };
      }
    }

    const versions = await ensureAvailableVersions(state, provider, pkg);
    if (versions.length === 0) {
      const incompatibility: Incompatibility = {
        id: 0,
        terms: [{ pkg, range: normalize(range), positive: true }],
        cause: { kind: "unavailable" },
        note: `No versions available for ${pkg} within required range.`,
      };
      return { kind: "conflict", incompatibility };
    }

    const allowed = await filterAllowedVersions(pkg, versions, range, provider, ctx);
    if (allowed.length === 0) {
      const incompatibility: Incompatibility = {
        id: 0,
        terms: [{ pkg, range: normalize(range), positive: true }],
        cause: { kind: "unavailable" },
        note: `No selectable versions of ${pkg} satisfy constraints.`,
      };
      return { kind: "conflict", incompatibility };
    }

    if (allowed.length === 1) {
      // Derived assignment will pin via propagation later.
      continue;
    }

    const lockedVersion = locked[pkg];
    let ordered = allowed;

    if (lockedVersion) {
      const idx = allowed.findIndex((version) => equalsSemVer(version, lockedVersion));
      if (idx >= 0) {
        const preferred = allowed[idx];
        ordered = [preferred, ...allowed.slice(0, idx), ...allowed.slice(idx + 1)];
      }
    }

    const preferNewest = ctx.preferNewest ?? true;
    const chosen = preferNewest ? ordered[0] : ordered[ordered.length - 1];
    return { kind: "decide", pkg, version: { ...chosen } };
  }

  return { kind: "none" };
}
