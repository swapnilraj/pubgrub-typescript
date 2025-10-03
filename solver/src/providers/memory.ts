import { compareSemVer } from "../semver/compare.js";
import { normalize } from "../semver/range.js";
import type {
  DependencyConstraint,
  DependencyProvider,
  PackageName,
  ResolutionContext,
  SemVer,
  VersionRange,
} from "../core/types.js";

export interface MemoryDependency {
  range: VersionRange;
  source?: string;
}

export interface MemoryPackageVersion {
  version: SemVer;
  dependencies?: Record<PackageName, VersionRange | MemoryDependency>;
  yanked?: boolean;
  source?: string;
}

export type MemoryRegistry = Record<PackageName, MemoryPackageVersion[]>;

function cloneSemVer(version: SemVer): SemVer {
  return {
    major: version.major,
    minor: version.minor,
    patch: version.patch,
    prerelease: version.prerelease ? [...version.prerelease] : undefined,
    build: version.build ? [...version.build] : undefined,
  };
}

function cloneRangeMap(
  map: Record<PackageName, VersionRange | MemoryDependency> | undefined
): Record<PackageName, DependencyConstraint> {
  if (!map) {
    return {};
  }

  const result: Record<PackageName, DependencyConstraint> = {};
  for (const [name, range] of Object.entries(map)) {
    if (Array.isArray(range)) {
      result[name] = {
        range: range.map((interval) => ({
          lower: { v: cloneSemVer(interval.lower.v), inclusive: interval.lower.inclusive },
          upper: { v: cloneSemVer(interval.upper.v), inclusive: interval.upper.inclusive },
        })),
      };
    } else {
      result[name] = {
        range: range.range.map((interval) => ({
          lower: { v: cloneSemVer(interval.lower.v), inclusive: interval.lower.inclusive },
          upper: { v: cloneSemVer(interval.upper.v), inclusive: interval.upper.inclusive },
        })),
        source: range.source,
      };
    }
  }

  return result;
}

function findEntry(
  registry: MemoryRegistry,
  pkg: PackageName,
  version: SemVer
): MemoryPackageVersion | undefined {
  const entries = registry[pkg];
  if (!entries) {
    return undefined;
  }

  return entries.find((entry) =>
    entry.version.major === version.major &&
    entry.version.minor === version.minor &&
    entry.version.patch === version.patch &&
    JSON.stringify(entry.version.prerelease ?? []) === JSON.stringify(version.prerelease ?? [])
  );
}

export class MemoryProvider implements DependencyProvider {
  constructor(private readonly registry: MemoryRegistry) {}

  async availableVersions(pkg: PackageName): Promise<SemVer[]> {
    const entries = this.registry[pkg] ?? [];
    return entries
      .map((entry) => cloneSemVer(entry.version))
      .sort((a, b) => compareSemVer(b, a));
  }

  async dependenciesOf(
    pkg: PackageName,
    version: SemVer,
    _ctx: ResolutionContext
  ): Promise<Record<PackageName, DependencyConstraint>> {
    const entry = findEntry(this.registry, pkg, version);
    if (!entry) {
      throw new Error(`Unknown package version ${pkg}@${version.major}.${version.minor}.${version.patch}`);
    }

    const deps = cloneRangeMap(entry.dependencies);
    for (const value of Object.values(deps)) {
      value.range = normalize(value.range);
    }
    return deps;
  }

  async isYanked(pkg: PackageName, version: SemVer): Promise<boolean> {
    const entry = findEntry(this.registry, pkg, version);
    return entry?.yanked ?? false;
  }
}
