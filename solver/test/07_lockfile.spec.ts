import { describe, expect, it } from "vitest";

import { solve } from "../src/index.js";
import type { MemoryRegistry } from "../src/providers/memory.js";
import { MemoryProvider } from "../src/providers/memory.js";
import { anyRange, closedRange, interval, semver } from "./helpers.js";

const ROOT = "app";

describe("lockfile behaviour", () => {
  it("keeps compatible locked dependencies", async () => {
    const registry: MemoryRegistry = {
      foo: [
        {
          version: semver(1, 0, 0),
          dependencies: { bar: closedRange(semver(1, 0, 0)) },
        },
        {
          version: semver(1, 0, 1),
          dependencies: { bar: closedRange(semver(1, 0, 1)) },
        },
        {
          version: semver(1, 0, 2),
          dependencies: { bar: closedRange(semver(1, 0, 2)) },
        },
      ],
      bar: [
        { version: semver(1, 0, 0) },
        { version: semver(1, 0, 1) },
        { version: semver(1, 0, 2) },
      ],
    };

    const provider = new MemoryProvider(registry);

    const initial = await solve({
      root: ROOT,
      rootReqs: { foo: closedRange(semver(1, 0, 1)) },
      provider,
    });

    expect(initial.kind).toBe("sat");
    if (initial.kind !== "sat") throw new Error("expected sat");

    const locked = initial.assignments;

    const second = await solve({
      root: ROOT,
      rootReqs: { foo: anyRange() },
      provider,
      locked,
    });

    expect(second.kind).toBe("sat");
    if (second.kind === "sat") {
      expect(second.assignments).toMatchObject({
        foo: semver(1, 0, 1),
        bar: semver(1, 0, 1),
      });
    }
  });

  it("upgrades locked dependencies when required", async () => {
    const registry: MemoryRegistry = {
      foo: [
        {
          version: semver(1, 0, 0),
          dependencies: { bar: closedRange(semver(1, 0, 0)) },
        },
        {
          version: semver(1, 0, 1),
          dependencies: { bar: closedRange(semver(1, 0, 1)) },
        },
        {
          version: semver(1, 0, 2),
          dependencies: { bar: closedRange(semver(1, 0, 2)) },
        },
      ],
      bar: [
        { version: semver(1, 0, 0) },
        { version: semver(1, 0, 1) },
        { version: semver(1, 0, 2) },
      ],
    };

    const provider = new MemoryProvider(registry);

    const initial = await solve({
      root: ROOT,
      rootReqs: { foo: closedRange(semver(1, 0, 1)) },
      provider,
    });

    expect(initial.kind).toBe("sat");
    if (initial.kind !== "sat") throw new Error("expected sat");

    const locked = initial.assignments;

    const upgraded = await solve({
      root: ROOT,
      rootReqs: {
        foo: interval(semver(1, 0, 1), null, { lowerInclusive: false }),
      },
      provider,
      locked,
      context: { preferNewest: true },
    });

    expect(upgraded.kind).toBe("sat");
    if (upgraded.kind === "sat") {
      expect(upgraded.assignments).toMatchObject({
        foo: semver(1, 0, 2),
        bar: semver(1, 0, 2),
      });
    }
  });

  it("keeps unrelated locked dependencies", async () => {
    const registry: MemoryRegistry = {
      foo: [
        {
          version: semver(1, 0, 0),
          dependencies: { bar: closedRange(semver(1, 0, 0)) },
        },
        {
          version: semver(1, 0, 1),
          dependencies: { bar: closedRange(semver(1, 0, 1)) },
        },
        {
          version: semver(1, 0, 2),
          dependencies: { bar: closedRange(semver(1, 0, 2)) },
        },
      ],
      bar: [
        { version: semver(1, 0, 0) },
        { version: semver(1, 0, 1) },
        { version: semver(1, 0, 2) },
      ],
      baz: [{ version: semver(1, 0, 0) }],
    };

    const provider = new MemoryProvider(registry);

    const initial = await solve({
      root: ROOT,
      rootReqs: { baz: closedRange(semver(1, 0, 0)) },
      provider,
    });

    expect(initial.kind).toBe("sat");
    if (initial.kind !== "sat") throw new Error("expected sat");

    const locked = initial.assignments;

    const second = await solve({
      root: ROOT,
      rootReqs: { foo: anyRange() },
      provider,
      locked,
    });

    expect(second.kind).toBe("sat");
    if (second.kind === "sat") {
      expect(second.assignments).toMatchObject({
        foo: semver(1, 0, 2),
        bar: semver(1, 0, 2),
      });
    }
  });

  it("unlocks dependencies when needed", async () => {
    const registry: MemoryRegistry = {
      foo: [
        {
          version: semver(1, 0, 0),
          dependencies: { bar: interval(null, semver(2, 0, 0)) },
        },
        {
          version: semver(2, 0, 0),
          dependencies: { bar: interval(null, semver(3, 0, 0)) },
        },
      ],
      bar: [
        {
          version: semver(1, 0, 0),
          dependencies: { baz: interval(null, semver(2, 0, 0)) },
        },
        {
          version: semver(2, 0, 0),
          dependencies: { baz: interval(null, semver(3, 0, 0)) },
        },
      ],
      baz: [
        {
          version: semver(1, 0, 0),
          dependencies: { qux: interval(null, semver(2, 0, 0)) },
        },
        {
          version: semver(2, 0, 0),
          dependencies: { qux: interval(null, semver(3, 0, 0)) },
        },
      ],
      qux: [
        { version: semver(1, 0, 0) },
        { version: semver(2, 0, 0) },
      ],
      newdep: [
        {
          version: semver(2, 0, 0),
          dependencies: { baz: interval(semver(1, 5, 0), null) },
        },
      ],
    };

    const provider = new MemoryProvider(registry);

    const initial = await solve({
      root: ROOT,
      rootReqs: { foo: closedRange(semver(1, 0, 0)) },
      provider,
    });

    expect(initial.kind).toBe("sat");
    if (initial.kind !== "sat") throw new Error("expected sat");

    const locked = initial.assignments;

    const second = await solve({
      root: ROOT,
      rootReqs: {
        foo: anyRange(),
        newdep: closedRange(semver(2, 0, 0)),
      },
      provider,
      locked,
      context: { preferNewest: true },
    });

    expect(second.kind).toBe("sat");
    if (second.kind === "sat") {
      expect(second.assignments).toMatchObject({
        foo: semver(2, 0, 0),
        bar: semver(2, 0, 0),
        baz: semver(2, 0, 0),
        qux: semver(1, 0, 0),
        newdep: semver(2, 0, 0),
      });
    }
  });

  it("reports locked dependency conflicts clearly", async () => {
    const registry: MemoryRegistry = {
      foo: [
        {
          version: semver(1, 0, 0),
          dependencies: { bar: interval(semver(2, 0, 0), null) },
        },
      ],
      bar: [
        { version: semver(1, 0, 0) },
        { version: semver(2, 0, 0) },
      ],
    };

    const provider = new MemoryProvider(registry);

    const initial = await solve({
      root: ROOT,
      rootReqs: { foo: closedRange(semver(1, 0, 0)) },
      provider,
    });

    expect(initial.kind).toBe("sat");
    if (initial.kind !== "sat") throw new Error("expected sat");

    const locked = initial.assignments;

    const second = await solve({
      root: ROOT,
      rootReqs: {
        foo: anyRange(),
        bar: interval(null, semver(2, 0, 0), { upperInclusive: false }),
      },
      provider,
      locked,
    });

    expect(second.kind).toBe("unsat");
  });
});
