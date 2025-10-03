import { describe, expect, it } from "vitest";

import { solve } from "../src/index.js";
import type { MemoryRegistry } from "../src/providers/memory.js";
import { MemoryProvider } from "../src/providers/memory.js";
import { anyRange, closedRange, semver } from "./helpers.js";

const ROOT = "myapp";

describe("package sources", () => {
  it("detects mismatched hosted and path dependencies", async () => {
    const registry: MemoryRegistry = {
      shared: [{ version: semver(1, 0, 0) }],
      foo: [
        {
          version: semver(1, 0, 0),
          dependencies: {
            shared: { range: closedRange(semver(1, 0, 0)), source: "hosted" },
          },
        },
      ],
      bar: [
        {
          version: semver(1, 0, 0),
          dependencies: {
            shared: { range: closedRange(semver(1, 0, 0)), source: "path" },
          },
        },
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
      rootSources: { bar: "path" },
    });

    expect(result.kind).toBe("unsat");
  });

  it("returns unsat for unknown root source", async () => {
    const registry: MemoryRegistry = {
      foo: [{ version: semver(1, 0, 0) }],
    };

    const provider = new MemoryProvider(registry);
    const result = await solve({
      root: ROOT,
      rootReqs: { foo: closedRange(semver(1, 0, 0)) },
      provider,
      rootSources: { foo: "bad" },
    });

    expect(result.kind).toBe("unsat");
  });

  it("returns unsat for dependency requiring unknown source", async () => {
    const registry: MemoryRegistry = {
      foo: [
        {
          version: semver(1, 0, 0),
          dependencies: {
            bar: { range: closedRange(semver(1, 0, 0)), source: "bad" },
          },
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

    expect(result.kind).toBe("unsat");
  });

  it("allows matching path sources", async () => {
    const registry: MemoryRegistry = {
      shared: [{ version: semver(1, 0, 0) }],
      foo: [
        {
          version: semver(1, 0, 0),
          dependencies: {
            shared: { range: closedRange(semver(1, 0, 0)), source: "path" },
          },
        },
      ],
    };

    const provider = new MemoryProvider(registry);
    const result = await solve({
      root: ROOT,
      rootReqs: { foo: closedRange(semver(1, 0, 0)) },
      provider,
      rootSources: { foo: "path", shared: "path" },
    });

    expect(result.kind).toBe("sat");
    if (result.kind === "sat") {
      expect(result.assignments).toMatchObject({
        foo: semver(1, 0, 0),
        shared: semver(1, 0, 0),
      });
    }
  });
});
