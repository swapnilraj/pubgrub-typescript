import type { Incompatibility, PackageName, State, VersionRange } from "./types.js";
interface Deduction {
    pkg: PackageName;
    range: VersionRange;
    incompatibility: Incompatibility;
}
export interface PropagationResult {
    conflict: Incompatibility | null;
    derived: Deduction[];
}
export declare function propagate(state: State): PropagationResult;
export {};
