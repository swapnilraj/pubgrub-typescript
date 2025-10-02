import type { SemVer, VersionRange } from "../src/core/types.js";

const MIN_VERSION: SemVer = { major: 0, minor: 0, patch: 0 };
const MAX_VERSION: SemVer = {
  major: Number.MAX_SAFE_INTEGER,
  minor: Number.MAX_SAFE_INTEGER,
  patch: Number.MAX_SAFE_INTEGER,
};

export function semver(major: number, minor: number, patch: number): SemVer {
  return { major, minor, patch };
}

export function closedRange(version: SemVer): VersionRange {
  return [
    {
      lower: { v: { ...version }, inclusive: true },
      upper: { v: { ...version }, inclusive: true },
    },
  ];
}

export function interval(
  lower: SemVer | null,
  upper: SemVer | null,
  options: { lowerInclusive?: boolean; upperInclusive?: boolean } = {}
): VersionRange {
  const lowerValue = lower ? { ...lower } : { ...MIN_VERSION };
  const upperValue = upper ? { ...upper } : { ...MAX_VERSION };
  const lowerInclusive = options.lowerInclusive ?? true;
  const upperInclusive = options.upperInclusive ?? (upper !== null ? false : true);

  return [
    {
      lower: { v: lowerValue, inclusive: lowerInclusive },
      upper: { v: upperValue, inclusive: upperInclusive },
    },
  ];
}

export function anyRange(): VersionRange {
  return interval(null, null);
}

export function union(...ranges: VersionRange[]): VersionRange {
  return ranges.flat();
}
