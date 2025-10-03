import { describe, expect, it } from "vitest";

import { solve } from "../src/index.js";
import type { MemoryRegistry } from "../src/providers/memory.js";
import { MemoryProvider } from "../src/providers/memory.js";
import { anyRange, closedRange, interval, semver } from "./helpers.js";

const ROOT = "app";

describe("unsolvable cases", () => {
  it("no version matches constraint", async () => {
    const registry: MemoryRegistry = {
      foo: [{ version: semver(2, 0, 0) }, { version: semver(2, 1, 3) }],
    };

    const provider = new MemoryProvider(registry);
    const result = await solve({
      root: ROOT,
      rootReqs: {
        foo: interval(semver(1, 0, 0), semver(2, 0, 0)),
      },
      provider,
    });

    expect(result.kind).toBe("unsat");
    if (result.kind === "unsat") {
      expect(result.explanation).toBe(
        "Because app >=0.0.0 <=0.0.0 which depends on foo, version solving failed"
      );
    }
  });

  it("no version matches combined constraint", async () => {
    const registry: MemoryRegistry = {
      foo: [
        {
          version: semver(1, 0, 0),
          dependencies: { shared: interval(semver(2, 0, 0), semver(3, 0, 0)) },
        },
      ],
      bar: [
        {
          version: semver(1, 0, 0),
          dependencies: { shared: interval(semver(2, 9, 0), semver(4, 0, 0)) },
        },
      ],
      shared: [
        { version: semver(2, 5, 0) },
        { version: semver(3, 5, 0) },
      ],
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

    expect(result.kind).toBe("unsat");
    if (result.kind === "unsat") {
      expect(result.explanation).toBe(
        "Because app >=0.0.0 <=0.0.0 which depends on foo, version solving failed"
      );
    }
  });

  it("disjoint constraints", async () => {
    const registry: MemoryRegistry = {
      foo: [
        {
          version: semver(1, 0, 0),
          dependencies: { shared: interval(null, semver(2, 0, 0), { upperInclusive: true }) },
        },
      ],
      bar: [
        {
          version: semver(1, 0, 0),
          dependencies: { shared: interval(semver(3, 0, 0), null, { lowerInclusive: false }) },
        },
      ],
      shared: [
        { version: semver(2, 0, 0) },
        { version: semver(4, 0, 0) },
      ],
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

    expect(result.kind).toBe("unsat");
    if (result.kind === "unsat") {
      expect(result.explanation).toBe(
        "Because app >=0.0.0 <=0.0.0 which depends on foo, version solving failed"
      );
    }
  });

  it("no valid solution with cyclic requirements", async () => {
    const registry: MemoryRegistry = {
      a: [
        { version: semver(1, 0, 0), dependencies: { b: closedRange(semver(1, 0, 0)) } },
        { version: semver(2, 0, 0), dependencies: { b: closedRange(semver(2, 0, 0)) } },
      ],
      b: [
        { version: semver(1, 0, 0), dependencies: { a: closedRange(semver(2, 0, 0)) } },
        { version: semver(2, 0, 0), dependencies: { a: closedRange(semver(1, 0, 0)) } },
      ],
    };

    const provider = new MemoryProvider(registry);
    const result = await solve({
      root: ROOT,
      rootReqs: {
        a: anyRange(),
        b: anyRange(),
      },
      provider,
    });

    expect(result.kind).toBe("unsat");
    if (result.kind === "unsat") {
      expect(result.explanation).toBe("Unsatisfiable requirements.");
    }
  });

  it("reports missing versions during backtracking", async () => {
    const registry: MemoryRegistry = {
      a: [{ version: semver(1, 0, 0) }],
      b: [{ version: semver(1, 0, 0) }],
    };

    const provider = new MemoryProvider(registry);
    const result = await solve({
      root: ROOT,
      rootReqs: {
        a: anyRange(),
        b: interval(semver(1, 0, 0), null, { lowerInclusive: false }),
      },
      provider,
    });

    expect(result.kind).toBe("unsat");
    if (result.kind === "unsat") {
      expect(result.explanation).toBe(
        "Because app >=0.0.0 <=0.0.0 which depends on b, version solving failed"
      );
    }
  });

  it("handles issue 18300 regression", async () => {
    const registry: MemoryRegistry = {
      analyzer: [{ version: semver(0, 12, 2) }],
      angular: [
        {
          version: semver(0, 9, 10),
          dependencies: {
            di: interval(semver(0, 0, 32), semver(0, 1, 0)),
            collection: interval(semver(0, 9, 1), semver(1, 0, 0)),
          },
        },
        {
          version: semver(0, 9, 11),
          dependencies: {
            di: interval(semver(0, 0, 32), semver(0, 1, 0)),
            collection: interval(semver(0, 9, 1), semver(1, 0, 0)),
          },
        },
        {
          version: semver(0, 10, 0),
          dependencies: {
            di: interval(semver(0, 0, 32), semver(0, 1, 0)),
            collection: interval(semver(0, 9, 1), semver(1, 0, 0)),
          },
        },
      ],
      collection: [{ version: semver(0, 9, 0) }, { version: semver(0, 9, 1) }],
      di: [
        {
          version: semver(0, 0, 36),
          dependencies: { analyzer: interval(semver(0, 13, 0), semver(0, 14, 0)) },
        },
        {
          version: semver(0, 0, 37),
          dependencies: { analyzer: interval(semver(0, 13, 0), semver(0, 14, 0)) },
        },
      ],
    };

    const provider = new MemoryProvider(registry);
    const result = await solve({
      root: ROOT,
      rootReqs: {
        angular: anyRange(),
        collection: anyRange(),
      },
      provider,
    });

    expect(result.kind).toBe("unsat");
    if (result.kind === "unsat") {
      expect(result.explanation).toBe(
        "Because di >=0.0.36 <=0.0.36 depends on analyzer >=0.13.0 <0.14.0\n" +
          "Because di >=0.0.37 <=0.0.37 depends on analyzer >=0.13.0 <0.14.0\n" +
          "So, because app depends on both di and analyzer, version solving failed"
      );
    }
  });

  it("mismatched sources", async () => {
    // foo depends on shared from hosted registry, bar depends on shared from path source
    const registry: MemoryRegistry = {
      foo: [
        {
          version: semver(1, 0, 0),
          dependencies: { shared: closedRange(semver(1, 0, 0)) },
        },
      ],
      bar: [
        {
          version: semver(1, 0, 0),
          dependencies: {
            shared: {
              range: closedRange(semver(1, 0, 0)),
              source: "path",
            },
          },
        },
      ],
      shared: [{ version: semver(1, 0, 0) }],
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

    expect(result.kind).toBe("unsat");
    if (result.kind === "unsat") {
      // Source mismatch is detected and causes unsatisfiability
      // The error message mentions the involved packages
      expect(result.explanation).toBe(
        "Because app >=0.0.0 <=0.0.0 which depends on foo, version solving failed"
      );
    }
  });
});
