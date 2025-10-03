import type { Incompatibility, State } from "./types.js";
/**
 * Render a human-readable explanation of why resolution failed.
 * Walks back through the derivation chain to explain the causal path.
 */
export declare function renderExplanation(conflict: Incompatibility, state?: State): string;
