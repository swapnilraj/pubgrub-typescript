import type { DependencyConstraint, DependencyProvider, PackageName, ResolutionContext, SemVer, VersionRange } from "../core/types.js";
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
export declare class MemoryProvider implements DependencyProvider {
    private readonly registry;
    constructor(registry: MemoryRegistry);
    availableVersions(pkg: PackageName): Promise<SemVer[]>;
    dependenciesOf(pkg: PackageName, version: SemVer, _ctx: ResolutionContext): Promise<Record<PackageName, DependencyConstraint>>;
    isYanked(pkg: PackageName, version: SemVer): Promise<boolean>;
}
