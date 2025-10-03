import { describe, expect, it } from "vitest";

import { solve } from "../src/index.js";
import type { MemoryRegistry } from "../src/providers/memory.js";
import { MemoryProvider } from "../src/providers/memory.js";
import { closedRange, interval, semver } from "./helpers.js";

const ROOT = "myapp";

describe("dev dependency", () => {
  it("includes root dev dependencies", async () => {
    const registry: MemoryRegistry = {
      foo: [{ version: semver(1, 0, 0) }],
      bar: [{ version: semver(1, 0, 0) }],
    };

    const provider = new MemoryProvider(registry);

    const result = await solve({
      root: ROOT,
      rootReqs: {
        foo: closedRange(semver(1, 0, 0)),
        bar: closedRange(semver(1, 0, 0)),
      },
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

  it("includes dev dependency transitive dependencies", async () => {
    const registry: MemoryRegistry = {
      foo: [
        {
          version: semver(1, 0, 0),
          dependencies: { bar: closedRange(semver(1, 0, 0)) },
        },
      ],
      bar: [{ version: semver(1, 0, 0) }],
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

  it("ignores dependency dev dependencies", async () => {
    const registry: MemoryRegistry = {
      foo: [{ version: semver(1, 0, 0) }],
      bar: [{ version: semver(1, 0, 0) }],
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
      expect(result.assignments).not.toHaveProperty("bar");
    }
  });

  it("chooses a version satisfying both dependency and dev ranges", async () => {
    const registry: MemoryRegistry = {
      foo: [
        { version: semver(1, 0, 0) },
        { version: semver(2, 0, 0) },
        { version: semver(3, 0, 0) },
      ],
    };

    const provider = new MemoryProvider(registry);

    const result = await solve({
      root: ROOT,
      rootReqs: {
        foo: interval(semver(2, 0, 0), semver(3, 0, 0), { upperInclusive: false }),
      },
      provider,
    });

    expect(result.kind).toBe("sat");
    if (result.kind === "sat") {
      expect(result.assignments).toMatchObject({
        foo: semver(2, 0, 0),
      });
    }
  });

  it("fails when dev constraint cannot be satisfied", async () => {
    const registry: MemoryRegistry = {
      foo: [{ version: semver(1, 0, 0) }],
    };

    const provider = new MemoryProvider(registry);

    const result = await solve({
      root: ROOT,
      rootReqs: {
        foo: interval(semver(2, 0, 0), semver(3, 0, 0), { upperInclusive: false }),
      },
      provider,
    });

    expect(result.kind).toBe("unsat");
  });
});
