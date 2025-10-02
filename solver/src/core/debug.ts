// Debug logging utilities for PubGrub solver
// Set DEBUG_PUBGRUB environment variable to enable logging

const DEBUG = process.env.DEBUG_PUBGRUB === "true";

export function debugLog(category: string, message: string, ...args: unknown[]): void {
  if (DEBUG) {
    console.log(`[${category}]`, message, ...args);
  }
}

export function debugError(category: string, message: string, ...args: unknown[]): void {
  if (DEBUG) {
    console.error(`[${category}]`, message, ...args);
  }
}
