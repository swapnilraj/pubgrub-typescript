import { describe, expect, it } from "vitest";

import { solve } from "../src/index.js";
import type { MemoryRegistry } from "../src/providers/memory.js";
import { MemoryProvider } from "../src/providers/memory.js";
import { anyRange, closedRange, semver } from "./helpers.js";

const ROOT = "app";

describe("downgrade mode", () => {
  it("selects lowest matching version", async () => {
    const registry: MemoryRegistry = {
      foo: [{ version: semver(1, 0, 0) }, { version: semver(2, 0, 0) }],
    };

    const provider = new MemoryProvider(registry);
    const result = await solve({
      root: ROOT,
      rootReqs: { foo: anyRange() },
      provider,
      downgrade: true,
    });

    expect(result.kind).toBe("sat");
    if (result.kind === "sat") {
      expect(result.assignments).toMatchObject({ foo: semver(1, 0, 0) });
    }
  });

  it("respects dependency constraints while downgrading", async () => {
    const registry: MemoryRegistry = {
      foo: [
        { version: semver(1, 0, 0), dependencies: { bar: closedRange(semver(1, 0, 0)) } },
        { version: semver(2, 0, 0), dependencies: { bar: closedRange(semver(2, 0, 0)) } },
      ],
      bar: [{ version: semver(1, 0, 0) }, { version: semver(2, 0, 0) }],
    };

    const provider = new MemoryProvider(registry);
    const result = await solve({
      root: ROOT,
      rootReqs: { foo: anyRange() },
      provider,
      downgrade: true,
    });

    expect(result.kind).toBe("sat");
    if (result.kind === "sat") {
      expect(result.assignments).toMatchObject({
        foo: semver(1, 0, 0),
        bar: semver(1, 0, 0),
      });
    }
  });
});
