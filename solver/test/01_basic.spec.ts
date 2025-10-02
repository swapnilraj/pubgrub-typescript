import { describe, expect, it } from "vitest";

import { solve } from "../src/index.js";
import type { MemoryRegistry } from "../src/providers/memory.js";
import { MemoryProvider } from "../src/providers/memory.js";
import { closedRange, interval, semver, anyRange } from "./helpers.js";

const ROOT = "app";

describe("basic resolution", () => {
  it("no dependencies", async () => {
    const provider = new MemoryProvider({});

    const result = await solve({
      root: ROOT,
      rootReqs: {},
      provider,
    });

    expect(result.kind).toBe("sat");
    if (result.kind === "sat") {
      expect(result.assignments).toEqual({});
    }
  });

  it("simple dependency tree", async () => {
    const registry: MemoryRegistry = {
      a: [
        {
          version: semver(1, 0, 0),
          dependencies: {
            aa: closedRange(semver(1, 0, 0)),
            ab: closedRange(semver(1, 0, 0)),
          },
        },
      ],
      aa: [{ version: semver(1, 0, 0) }],
      ab: [{ version: semver(1, 0, 0) }],
      b: [
        {
          version: semver(1, 0, 0),
          dependencies: {
            ba: closedRange(semver(1, 0, 0)),
            bb: closedRange(semver(1, 0, 0)),
          },
        },
      ],
      ba: [{ version: semver(1, 0, 0) }],
      bb: [{ version: semver(1, 0, 0) }],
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
      expect(result.assignments).toEqual({
        a: semver(1, 0, 0),
        aa: semver(1, 0, 0),
        ab: semver(1, 0, 0),
        b: semver(1, 0, 0),
        ba: semver(1, 0, 0),
        bb: semver(1, 0, 0),
      });
    }
  });

  it("shared dependency with overlapping constraints", async () => {
    const registry: MemoryRegistry = {
      a: [
        {
          version: semver(1, 0, 0),
          dependencies: { shared: interval(semver(2, 0, 0), semver(4, 0, 0)) },
        },
      ],
      b: [
        {
          version: semver(1, 0, 0),
          dependencies: { shared: interval(semver(3, 0, 0), semver(5, 0, 0)) },
        },
      ],
      shared: [
        { version: semver(2, 0, 0) },
        { version: semver(3, 0, 0) },
        { version: semver(3, 6, 9) },
        { version: semver(4, 0, 0) },
        { version: semver(5, 0, 0) },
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
      expect(result.assignments.shared).toEqual(semver(3, 6, 9));
    }
  });

  it("shared dependency where dependent version affects other dependencies", async () => {
    const registry: MemoryRegistry = {
      foo: [
        { version: semver(1, 0, 0) },
        {
          version: semver(1, 0, 1),
          dependencies: { bang: closedRange(semver(1, 0, 0)) },
        },
        {
          version: semver(1, 0, 2),
          dependencies: { whoop: closedRange(semver(1, 0, 0)) },
        },
        {
          version: semver(1, 0, 3),
          dependencies: { zoop: closedRange(semver(1, 0, 0)) },
        },
      ],
      bar: [
        {
          version: semver(1, 0, 0),
          dependencies: { foo: interval(semver(0, 0, 0), semver(1, 0, 1), { upperInclusive: true }) },
        },
      ],
      bang: [{ version: semver(1, 0, 0) }],
      whoop: [{ version: semver(1, 0, 0) }],
      zoop: [{ version: semver(1, 0, 0) }],
    };

    const provider = new MemoryProvider(registry);

    const result = await solve({
      root: ROOT,
      rootReqs: {
        foo: interval(semver(0, 0, 0), semver(1, 0, 2), { upperInclusive: true }),
        bar: closedRange(semver(1, 0, 0)),
      },
      provider,
    });

    expect(result.kind).toBe("sat");
    if (result.kind === "sat") {
      expect(result.assignments).toMatchObject({
        foo: semver(1, 0, 1),
        bar: semver(1, 0, 0),
        bang: semver(1, 0, 0),
      });
      expect(result.assignments).not.toHaveProperty("whoop");
      expect(result.assignments).not.toHaveProperty("zoop");
    }
  });

  it("circular dependency", async () => {
    const registry: MemoryRegistry = {
      foo: [
        {
          version: semver(1, 0, 0),
          dependencies: { bar: closedRange(semver(1, 0, 0)) },
        },
      ],
      bar: [
        {
          version: semver(1, 0, 0),
          dependencies: { foo: closedRange(semver(1, 0, 0)) },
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
        bar: semver(1, 0, 0),
      });
    }
  });

  it("removed dependency", async () => {
    const registry: MemoryRegistry = {
      foo: [
        { version: semver(1, 0, 0) },
        { version: semver(2, 0, 0) },
      ],
      bar: [
        { version: semver(1, 0, 0) },
        {
          version: semver(2, 0, 0),
          dependencies: { baz: closedRange(semver(1, 0, 0)) },
        },
      ],
      baz: [
        {
          version: semver(1, 0, 0),
          dependencies: { foo: closedRange(semver(2, 0, 0)) },
        },
      ],
    };

    const provider = new MemoryProvider(registry);

    const result = await solve({
      root: ROOT,
      rootReqs: {
        foo: closedRange(semver(1, 0, 0)),
        bar: anyRange(),
      },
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
    }
  });
});
