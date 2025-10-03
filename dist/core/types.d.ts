export type PackageName = string;
export interface SemVer {
    major: number;
    minor: number;
    patch: number;
    prerelease?: string[];
    build?: string[];
}
export interface VersionEndpoint {
    v: SemVer;
    inclusive: boolean;
}
export interface VersionInterval {
    lower: VersionEndpoint;
    upper: VersionEndpoint;
}
export type VersionRange = VersionInterval[];
export interface Term {
    pkg: PackageName;
    range: VersionRange;
    positive: boolean;
}
export interface DependencyConstraint {
    range: VersionRange;
    source?: string;
}
export type IncompatibilityId = number;
export type CauseKind = "external" | "dependency" | "unavailable" | "derived";
export interface DerivedCause {
    kind: CauseKind;
    parents?: [IncompatibilityId, IncompatibilityId];
}
export interface Incompatibility {
    id: IncompatibilityId;
    terms: Term[];
    cause?: DerivedCause;
    note?: string;
}
export interface Assignment {
    pkg: PackageName;
    range: VersionRange;
    decision: boolean;
    dl: number;
    cause?: IncompatibilityId;
    previous?: VersionRange;
    source?: string;
}
export interface State {
    solution: Assignment[];
    incompatibilities: Map<PackageName, Incompatibility[]>;
    incompatibilityById: Map<IncompatibilityId, Incompatibility>;
    assignmentIndex: Map<PackageName, number>;
    currentRanges: Map<PackageName, VersionRange>;
    availableVersions: Map<PackageName, SemVer[]>;
    packageSources: Map<PackageName, string>;
    nextIncompatibilityId: IncompatibilityId;
    currentDL: number;
}
export interface ResolutionContext {
    targetOS?: string;
    targetArch?: string;
    allowYanked?: boolean;
    preferNewest?: boolean;
    seed?: number;
}
export interface DependencyProvider {
    availableVersions(pkg: PackageName): Promise<SemVer[]>;
    dependenciesOf(pkg: PackageName, version: SemVer, ctx: ResolutionContext): Promise<Record<PackageName, DependencyConstraint>>;
    isYanked?(pkg: PackageName, version: SemVer): Promise<boolean>;
    allowPrereleaseByDefault?(pkg: PackageName): boolean;
    platformMarkers?(pkg: PackageName, version: SemVer, ctx: ResolutionContext): Promise<boolean>;
}
export interface SolveRequest {
    root: PackageName;
    rootReqs: Record<PackageName, VersionRange>;
    context?: ResolutionContext;
    provider: DependencyProvider;
    locked?: Record<PackageName, SemVer>;
    rootSources?: Record<PackageName, string>;
    overrides?: Partial<Record<PackageName, DependencyConstraint>>;
    downgrade?: boolean;
}
export interface SolveSuccess {
    kind: "sat";
    assignments: Record<PackageName, SemVer>;
}
export interface SolveFailure {
    kind: "unsat";
    explanation: string;
    proof: Incompatibility;
}
export type SolveResult = SolveSuccess | SolveFailure;
