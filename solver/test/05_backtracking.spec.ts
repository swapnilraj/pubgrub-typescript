import { describe, expect, it } from "vitest";

import { solve } from "../src/index.js";
import type { MemoryRegistry } from "../src/providers/memory.js";
import { MemoryProvider } from "../src/providers/memory.js";
import { closedRange, interval, semver } from "./helpers.js";

const ROOT = "app";

describe("backtracking", () => {
  it("circular dependency on older version", async () => {
    const registry: MemoryRegistry = {
      a: [
        {
          version: semver(1, 0, 0),
        },
        {
          version: semver(2, 0, 0),
          dependencies: { b: closedRange(semver(1, 0, 0)) },
        },
      ],
      b: [
        {
          version: semver(1, 0, 0),
          dependencies: { a: closedRange(semver(1, 0, 0)) },
        },
      ],
    };

    const provider = new MemoryProvider(registry);

    const result = await solve({
      root: ROOT,
      rootReqs: { a: interval(semver(0, 0, 0), semver(3, 0, 0)) },
      provider,
      context: { preferNewest: true },
    });

    expect(result.kind).toBe("sat");
    if (result.kind === "sat") {
      expect(result.assignments).toMatchObject({
        a: semver(1, 0, 0),
      });
      expect(result.assignments).not.toHaveProperty("b");
    }
  });

  it("diamond dependency graph", async () => {
    const registry: MemoryRegistry = {
      a: [
        {
          version: semver(2, 0, 0),
          dependencies: {
            b: closedRange(semver(2, 0, 0)),
            c: closedRange(semver(2, 0, 0)),
          },
        },
        {
          version: semver(1, 0, 0),
          dependencies: {
            b: closedRange(semver(1, 0, 0)),
            c: closedRange(semver(1, 0, 0)),
          },
        },
      ],
      b: [
        {
          version: semver(2, 0, 0),
          dependencies: { d: closedRange(semver(2, 0, 0)) },
        },
        {
          version: semver(1, 0, 0),
          dependencies: { d: closedRange(semver(1, 0, 0)) },
        },
      ],
      c: [
        {
          version: semver(2, 0, 0),
          dependencies: { d: closedRange(semver(1, 0, 0)) },
        },
        {
          version: semver(1, 0, 0),
          dependencies: { d: closedRange(semver(1, 0, 0)) },
        },
      ],
      d: [
        { version: semver(1, 0, 0) },
        { version: semver(2, 0, 0) },
      ],
    };

    const provider = new MemoryProvider(registry);

    const result = await solve({
      root: ROOT,
      rootReqs: { a: interval(semver(0, 0, 0), semver(3, 0, 0)) },
      provider,
      context: { preferNewest: true },
    });

    expect(result.kind).toBe("sat");
    if (result.kind === "sat") {
      expect(result.assignments).toMatchObject({
        a: semver(1, 0, 0),
        b: semver(1, 0, 0),
        c: semver(1, 0, 0),
        d: semver(1, 0, 0),
      });
    }
  });

  it("backjumps after partial satisfier", async () => {
    // This test ensures that when we have a conflict, we backjump to the
    // right decision level, not just the most recent one.
    const registry: MemoryRegistry = {
      a: [
        {
          version: semver(1, 0, 0),
          dependencies: {
            x: closedRange(semver(1, 0, 0)),
          },
        },
      ],
      b: [
        {
          version: semver(1, 0, 0),
          dependencies: {
            x: closedRange(semver(1, 0, 0)),
          },
        },
      ],
      x: [
        { version: semver(1, 0, 0) },
      ],
    };

    const provider = new MemoryProvider(registry);

    const result = await solve({
      root: ROOT,
      rootReqs: {
        a: closedRange(semver(1, 0, 0)),
        b: closedRange(semver(1, 0, 0)),
      },
      provider,
    });

    expect(result.kind).toBe("sat");
    if (result.kind === "sat") {
      expect(result.assignments).toMatchObject({
        a: semver(1, 0, 0),
        b: semver(1, 0, 0),
        x: semver(1, 0, 0),
      });
    }
  });

  it("rolls back leaf versions first", async () => {
    // When a conflict is found, we should try rolling back leaf packages
    // before rolling back packages closer to the root.
    const registry: MemoryRegistry = {
      foo: [
        {
          version: semver(1, 0, 0),
          dependencies: { bar: interval(semver(1, 0, 0), semver(2, 0, 0)) },
        },
      ],
      bar: [
        {
          version: semver(1, 0, 0),
        },
        {
          version: semver(1, 5, 0),
          dependencies: { baz: closedRange(semver(1, 0, 0)) },
        },
      ],
      baz: [
        {
          version: semver(1, 0, 0),
          dependencies: { qux: closedRange(semver(1, 0, 0)) },
        },
      ],
      qux: [
        { version: semver(2, 0, 0) },
      ],
    };

    const provider = new MemoryProvider(registry);

    const result = await solve({
      root: ROOT,
      rootReqs: { foo: closedRange(semver(1, 0, 0)) },
      provider,
      context: { preferNewest: true },
    });

    expect(result.kind).toBe("sat");
    if (result.kind === "sat") {
      expect(result.assignments).toMatchObject({
        foo: semver(1, 0, 0),
        bar: semver(1, 0, 0),
      });
      expect(result.assignments).not.toHaveProperty("baz");
      expect(result.assignments).not.toHaveProperty("qux");
    }
  });
});
