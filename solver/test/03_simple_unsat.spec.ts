import { describe, expect, it } from "vitest";

import { solve } from "../src/index.js";
import type { MemoryRegistry } from "../src/providers/memory.js";
import { MemoryProvider } from "../src/providers/memory.js";
import { interval, semver } from "./helpers.js";

const ROOT = "app";

describe("simple unsatisfiable", () => {
  it("no version in requested range", async () => {
    const registry: MemoryRegistry = {
      foo: [
        { version: semver(2, 0, 0) },
      ],
    };

    const provider = new MemoryProvider(registry);

    console.log("Starting solve...");
    const result = await solve({
      root: ROOT,
      rootReqs: {
        // Request foo in [1.0.0, 2.0.0) but only 2.0.0 exists
        foo: interval(semver(1, 0, 0), semver(2, 0, 0)),
      },
      provider,
    });

    console.log("Result:", result.kind);
    expect(result.kind).toBe("unsat");
  });
});
