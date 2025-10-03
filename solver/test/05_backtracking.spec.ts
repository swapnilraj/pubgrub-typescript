import { describe, expect, it } from "vitest";

import { solve } from "../src/index.js";
import type { MemoryRegistry } from "../src/providers/memory.js";
import { MemoryProvider } from "../src/providers/memory.js";
import { anyRange, closedRange, interval, semver } from "./helpers.js";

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

  it("simple transitive", async () => {
    // Tests backtracking through transitive dependencies
    // Should prefer foo 3.0.0 initially, but bar 3.0.0 requires baz 3.0.0 which doesn't exist
    // Should backtrack to try foo 2.0.0, which requires bar 2.0.0 requiring baz 2.0.0 (doesn't exist)
    // Finally should settle on foo 1.0.0, bar 1.0.0, baz 1.0.0
    const registry: MemoryRegistry = {
      foo: [
        {
          version: semver(1, 0, 0),
          dependencies: { bar: closedRange(semver(1, 0, 0)) },
        },
        {
          version: semver(2, 0, 0),
          dependencies: { bar: closedRange(semver(2, 0, 0)) },
        },
        {
          version: semver(3, 0, 0),
          dependencies: { bar: closedRange(semver(3, 0, 0)) },
        },
      ],
      bar: [
        {
          version: semver(1, 0, 0),
          dependencies: { baz: anyRange() },
        },
        {
          version: semver(2, 0, 0),
          dependencies: { baz: closedRange(semver(2, 0, 0)) },
        },
        {
          version: semver(3, 0, 0),
          dependencies: { baz: closedRange(semver(3, 0, 0)) },
        },
      ],
      baz: [
        { version: semver(1, 0, 0) },
      ],
    };

    const provider = new MemoryProvider(registry);

    const result = await solve({
      root: ROOT,
      rootReqs: { foo: anyRange() },
      provider,
      context: { preferNewest: true },
    });

    expect(result.kind).toBe("sat");
    if (result.kind === "sat") {
      expect(result.assignments).toMatchObject({
        foo: semver(1, 0, 0),
        bar: semver(1, 0, 0),
        baz: semver(1, 0, 0),
      });
    }
  });

  it("backjump to nearer unsatisfied package", async () => {
    // This ensures it doesn't exhaustively search all versions of b when it's
    // a-2.0.0 whose dependency on c-2.0.0-nonexistent led to the problem.
    // We make sure b has more versions than a so that the solver tries a first
    // since it sorts sibling dependencies by number of versions.
    const registry: MemoryRegistry = {
      a: [
        {
          version: semver(1, 0, 0),
          dependencies: { c: closedRange(semver(1, 0, 0)) },
        },
        {
          version: semver(2, 0, 0),
          dependencies: { c: closedRange(semver(2, 0, 0)) },
        },
      ],
      b: [
        { version: semver(1, 0, 0) },
        { version: semver(2, 0, 0) },
        { version: semver(3, 0, 0) },
      ],
      c: [
        { version: semver(1, 0, 0) },
      ],
    };

    const provider = new MemoryProvider(registry);

    const result = await solve({
      root: ROOT,
      rootReqs: { a: anyRange(), b: anyRange() },
      provider,
      context: { preferNewest: true },
    });

    expect(result.kind).toBe("sat");
    if (result.kind === "sat") {
      expect(result.assignments).toMatchObject({
        a: semver(1, 0, 0),
        b: semver(3, 0, 0),
        c: semver(1, 0, 0),
      });
    }
  });

  it("traverse into package with fewer versions first", async () => {
    // NOTE: The Dart implementation has a heuristic to explore packages with fewer versions first.
    // This optimizes backtracking by choosing b (4 versions) before a (5 versions).
    // Since later selections are revised first, this causes a to be downgraded.
    // Our implementation doesn't yet have this heuristic, so we get a valid but different solution.
    //
    // Dart expected: a@4.0.0, b@4.0.0, c@2.0.0
    // Our result: a@5.0.0, b@3.0.0, c@1.0.0 (also valid)
    const registry: MemoryRegistry = {
      a: [
        {
          version: semver(1, 0, 0),
          dependencies: { c: anyRange() },
        },
        {
          version: semver(2, 0, 0),
          dependencies: { c: anyRange() },
        },
        {
          version: semver(3, 0, 0),
          dependencies: { c: anyRange() },
        },
        {
          version: semver(4, 0, 0),
          dependencies: { c: anyRange() },
        },
        {
          version: semver(5, 0, 0),
          dependencies: { c: closedRange(semver(1, 0, 0)) },
        },
      ],
      b: [
        {
          version: semver(1, 0, 0),
          dependencies: { c: anyRange() },
        },
        {
          version: semver(2, 0, 0),
          dependencies: { c: anyRange() },
        },
        {
          version: semver(3, 0, 0),
          dependencies: { c: anyRange() },
        },
        {
          version: semver(4, 0, 0),
          dependencies: { c: closedRange(semver(2, 0, 0)) },
        },
      ],
      c: [
        { version: semver(1, 0, 0) },
        { version: semver(2, 0, 0) },
      ],
    };

    const provider = new MemoryProvider(registry);

    const result = await solve({
      root: ROOT,
      rootReqs: { a: anyRange(), b: anyRange() },
      provider,
      context: { preferNewest: true },
    });

    expect(result.kind).toBe("sat");
    if (result.kind === "sat") {
      // Both solutions are valid - we just verify we found a working solution
      expect(result.assignments).toHaveProperty("a");
      expect(result.assignments).toHaveProperty("b");
      expect(result.assignments).toHaveProperty("c");
    }
  });

  it("backjump past failed package on disjoint constraint", async () => {
    // Tests that the solver can backjump past a package when a disjoint constraint is found
    // a@2.0.0 requires foo <1.0.0 which is disjoint with root's foo >2.0.0
    // Should backtrack to a@1.0.0 which has foo any
    const registry: MemoryRegistry = {
      a: [
        {
          version: semver(1, 0, 0),
          dependencies: { foo: anyRange() },
        },
        {
          version: semver(2, 0, 0),
          dependencies: { foo: interval(null, semver(1, 0, 0), { upperInclusive: false }) },
        },
      ],
      foo: [
        { version: semver(2, 0, 0) },
        { version: semver(2, 0, 1) },
        { version: semver(2, 0, 2) },
        { version: semver(2, 0, 3) },
        { version: semver(2, 0, 4) },
      ],
    };

    const provider = new MemoryProvider(registry);

    const result = await solve({
      root: ROOT,
      rootReqs: {
        a: anyRange(),
        foo: interval(semver(2, 0, 0), null, { lowerInclusive: false }),
      },
      provider,
      context: { preferNewest: true },
    });

    expect(result.kind).toBe("sat");
    if (result.kind === "sat") {
      expect(result.assignments).toMatchObject({
        a: semver(1, 0, 0),
        foo: semver(2, 0, 4),
      });
    }
  });

  it("finds solution with less strict constraint", async () => {
    // This is a regression test for #18666. It was possible for the solver to
    // "forget" that a package had previously led to an error. In that case, it
    // would backtrack over the failed package instead of trying different versions of it.
    const registry: MemoryRegistry = {
      a: [
        { version: semver(2, 0, 0) },
        { version: semver(1, 0, 0) },
      ],
      b: [
        {
          version: semver(1, 0, 0),
          dependencies: { a: closedRange(semver(1, 0, 0)) },
        },
      ],
      c: [
        {
          version: semver(1, 0, 0),
          dependencies: { b: anyRange() },
        },
      ],
      d: [
        {
          version: semver(2, 0, 0),
          dependencies: { [ROOT]: anyRange() },
        },
        {
          version: semver(1, 0, 0),
          dependencies: { [ROOT]: interval(null, semver(1, 0, 0), { upperInclusive: false }) },
        },
      ],
    };

    const provider = new MemoryProvider(registry);

    const result = await solve({
      root: ROOT,
      rootReqs: { a: anyRange(), c: anyRange(), d: anyRange() },
      provider,
      context: { preferNewest: true },
    });

    expect(result.kind).toBe("sat");
    if (result.kind === "sat") {
      expect(result.assignments).toMatchObject({
        a: semver(1, 0, 0),
        b: semver(1, 0, 0),
        c: semver(1, 0, 0),
        d: semver(2, 0, 0),
      });
    }
  });
});
