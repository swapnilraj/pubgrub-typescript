import { describe, expect, it } from "vitest";

import { solve } from "../src/index.js";
import type { MemoryRegistry } from "../src/providers/memory.js";
import { MemoryProvider } from "../src/providers/memory.js";
import { anyRange, closedRange, interval, semver } from "./helpers.js";

const ROOT = "app";

describe("dependency overrides", () => {
  it("chooses best version matching override constraint", async () => {
    const registry: MemoryRegistry = {
      a: [{ version: semver(1, 0, 0) }, { version: semver(2, 0, 0) }, { version: semver(3, 0, 0) }],
    };

    const provider = new MemoryProvider(registry);
    const result = await solve({
      root: ROOT,
      rootReqs: { a: anyRange() },
      provider,
      overrides: {
        a: { range: interval(null, semver(3, 0, 0), { upperInclusive: false }) },
      },
    });

    expect(result.kind).toBe("sat");
    if (result.kind === "sat") {
      expect(result.assignments).toMatchObject({ a: semver(2, 0, 0) });
    }
  });

  it("applies override to transitive dependency", async () => {
    const registry: MemoryRegistry = {
      foo: [
        { version: semver(1, 0, 0), dependencies: { a: closedRange(semver(3, 0, 0)) } },
      ],
      a: [
        { version: semver(1, 0, 0) },
        { version: semver(2, 0, 0) },
        { version: semver(3, 0, 0) },
      ],
    };

    const provider = new MemoryProvider(registry);
    const result = await solve({
      root: ROOT,
      rootReqs: { foo: closedRange(semver(1, 0, 0)) },
      provider,
      overrides: {
        a: { range: closedRange(semver(2, 0, 0)) },
      },
    });

    expect(result.kind).toBe("sat");
    if (result.kind === "sat") {
      expect(result.assignments).toMatchObject({
        foo: semver(1, 0, 0),
        a: semver(2, 0, 0),
      });
    }
  });

  it("fails when override incompatible with locked dependency", async () => {
    const registry: MemoryRegistry = {
      foo: [{ version: semver(1, 0, 0) }, { version: semver(1, 0, 1) }],
    };

    const provider = new MemoryProvider(registry);
    const initial = await solve({
      root: ROOT,
      rootReqs: { foo: closedRange(semver(1, 0, 0)) },
      provider,
    });

    expect(initial.kind).toBe("sat");
    if (initial.kind !== "sat") throw new Error("expected sat");

    const result = await solve({
      root: ROOT,
      rootReqs: { foo: anyRange() },
      provider,
      locked: initial.assignments,
      overrides: {
        foo: { range: interval(semver(1, 0, 1), null) },
      },
    });

    expect(result.kind).toBe("unsat");
  });

  it("fails when no version matches override", async () => {
    const registry: MemoryRegistry = {
      foo: [{ version: semver(2, 0, 0) }],
    };

    const provider = new MemoryProvider(registry);
    const result = await solve({
      root: ROOT,
      rootReqs: { foo: anyRange() },
      provider,
      overrides: {
        foo: { range: interval(null, semver(1, 0, 0)) },
      },
    });

    expect(result.kind).toBe("unsat");
  });
});
