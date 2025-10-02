import type { SemVer } from "../core/types.js";

function compareIdentifier(a: string, b: string): number {
  const aNumeric = /^\d+$/.test(a);
  const bNumeric = /^\d+$/.test(b);

  if (aNumeric && bNumeric) {
    const diff = Number(a) - Number(b);
    return Math.sign(diff);
  }

  if (aNumeric) {
    return -1;
  }

  if (bNumeric) {
    return 1;
  }

  return a.localeCompare(b);
}

function comparePrerelease(a: string[] | undefined, b: string[] | undefined): number {
  if (!a?.length && !b?.length) {
    return 0;
  }

  if (!a?.length) {
    return 1;
  }

  if (!b?.length) {
    return -1;
  }

  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const aId = a[i];
    const bId = b[i];

    if (aId === undefined) {
      return -1;
    }

    if (bId === undefined) {
      return 1;
    }

    const cmp = compareIdentifier(aId, bId);
    if (cmp !== 0) {
      return cmp;
    }
  }

  return 0;
}

export function compareSemVer(a: SemVer, b: SemVer): number {
  if (a.major !== b.major) {
    return Math.sign(a.major - b.major);
  }

  if (a.minor !== b.minor) {
    return Math.sign(a.minor - b.minor);
  }

  if (a.patch !== b.patch) {
    return Math.sign(a.patch - b.patch);
  }

  const prereleaseCmp = comparePrerelease(a.prerelease, b.prerelease);
  if (prereleaseCmp !== 0) {
    return prereleaseCmp;
  }

  return 0;
}

export function equalsSemVer(a: SemVer, b: SemVer): boolean {
  return (
    a.major === b.major &&
    a.minor === b.minor &&
    a.patch === b.patch &&
    JSON.stringify(a.prerelease ?? []) === JSON.stringify(b.prerelease ?? []) &&
    JSON.stringify(a.build ?? []) === JSON.stringify(b.build ?? [])
  );
}
