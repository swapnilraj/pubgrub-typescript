import type { DependencyConstraint, DependencyProvider, Incompatibility, PackageName, ResolutionContext, SemVer, State } from "./types.js";
export declare function ensureAvailableVersions(state: State, provider: DependencyProvider, pkg: PackageName): Promise<SemVer[]>;
export type DecisionOutcome = {
    kind: "none";
} | {
    kind: "decide";
    pkg: PackageName;
    version: SemVer;
} | {
    kind: "conflict";
    incompatibility: Incompatibility;
};
export declare function chooseDecision(state: State, provider: DependencyProvider, ctx: ResolutionContext, locked: Record<PackageName, SemVer>, overrides: Partial<Record<PackageName, DependencyConstraint>>): Promise<DecisionOutcome>;
