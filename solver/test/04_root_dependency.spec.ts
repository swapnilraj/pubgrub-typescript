import { describe, expect, it } from "vitest";

import { solve } from "../src/index.js";
import type { MemoryRegistry } from "../src/providers/memory.js";
import { MemoryProvider } from "../src/providers/memory.js";
import { anyRange, closedRange, interval, semver } from "./helpers.js";

const ROOT = "myapp";

describe("root dependency", () => {
  it("allows other packages to depend on the root package", async () => {
    const registry: MemoryRegistry = {
      foo: [
        {
          version: semver(1, 0, 0),
          dependencies: { [ROOT]: anyRange() },
        },
      ],
    };

    const provider = new MemoryProvider(registry);

    const result = await solve({
      root: ROOT,
      rootReqs: { foo: closedRange(semver(1, 0, 0)) },
      provider,
    });

    expect(result.kind).toBe("sat");
    if (result.kind === "sat") {
      expect(result.assignments).toMatchObject({
        foo: semver(1, 0, 0),
      });
    }
  });

  it("fails when a dependency requires a higher root version", async () => {
    const highRange = interval(semver(0, 0, 0), semver(10, 0, 0), {
      lowerInclusive: false,
      upperInclusive: false,
    });

    const registry: MemoryRegistry = {
      foo: [
        {
          version: semver(1, 0, 0),
          dependencies: { [ROOT]: highRange },
        },
      ],
    };

    const provider = new MemoryProvider(registry);

    const result = await solve({
      root: ROOT,
      rootReqs: { foo: closedRange(semver(1, 0, 0)) },
      provider,
    });

    expect(result.kind).toBe("unsat");
    if (result.kind === "unsat") {
      expect(result.explanation).toContain("myapp");
    }
  });
});
