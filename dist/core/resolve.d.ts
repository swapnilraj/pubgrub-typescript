import type { Incompatibility, State } from "./types.js";
export interface ConflictResolution {
    incompatibility: Incompatibility;
    backjumpLevel: number;
}
export declare function resolveConflict(state: State, conflict: Incompatibility): ConflictResolution;
