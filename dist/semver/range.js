import { compareSemVer } from "./compare.js";
function cloneEndpoint(endpoint) {
    return { v: { ...endpoint.v }, inclusive: endpoint.inclusive };
}
function cloneInterval(interval) {
    return { lower: cloneEndpoint(interval.lower), upper: cloneEndpoint(interval.upper) };
}
function compareLower(a, b) {
    const cmp = compareSemVer(a.v, b.v);
    if (cmp !== 0) {
        return cmp;
    }
    if (a.inclusive === b.inclusive) {
        return 0;
    }
    return a.inclusive ? -1 : 1;
}
function compareUpper(a, b) {
    const cmp = compareSemVer(a.v, b.v);
    if (cmp !== 0) {
        return cmp;
    }
    if (a.inclusive === b.inclusive) {
        return 0;
    }
    return a.inclusive ? 1 : -1;
}
function maxLower(a, b) {
    return compareLower(a, b) >= 0 ? a : b;
}
function minUpper(a, b) {
    return compareUpper(a, b) <= 0 ? a : b;
}
function maxUpper(a, b) {
    return compareUpper(a, b) >= 0 ? a : b;
}
function isIntervalEmpty(interval) {
    const cmp = compareSemVer(interval.lower.v, interval.upper.v);
    if (cmp > 0) {
        return true;
    }
    if (cmp < 0) {
        return false;
    }
    return !(interval.lower.inclusive && interval.upper.inclusive);
}
function upperLessThanLower(upper, lower) {
    const cmp = compareSemVer(upper.v, lower.v);
    if (cmp < 0) {
        return true;
    }
    if (cmp > 0) {
        return false;
    }
    return !(upper.inclusive && lower.inclusive);
}
function sanitize(range) {
    return range
        .map((interval) => cloneInterval(interval))
        .filter((interval) => !isIntervalEmpty(interval));
}
export function normalize(range) {
    const intervals = sanitize(range);
    if (intervals.length === 0) {
        return [];
    }
    intervals.sort((a, b) => compareLower(a.lower, b.lower));
    const result = [];
    for (const interval of intervals) {
        const last = result[result.length - 1];
        if (!last) {
            result.push(interval);
            continue;
        }
        if (upperLessThanLower(last.upper, interval.lower)) {
            result.push(interval);
            continue;
        }
        const merged = {
            lower: last.lower,
            upper: maxUpper(last.upper, interval.upper),
        };
        result[result.length - 1] = cloneInterval(merged);
    }
    return result;
}
export function isEmpty(range) {
    return normalize(range).length === 0;
}
export function contains(range, version) {
    const normalized = normalize(range);
    for (const interval of normalized) {
        const lowerCmp = compareSemVer(version, interval.lower.v);
        if (lowerCmp < 0) {
            return false;
        }
        const upperCmp = compareSemVer(version, interval.upper.v);
        if (upperCmp > 0) {
            continue;
        }
        if (lowerCmp === 0 && !interval.lower.inclusive) {
            continue;
        }
        if (upperCmp === 0 && !interval.upper.inclusive) {
            continue;
        }
        if (lowerCmp > 0 && upperCmp < 0) {
            return true;
        }
        if (lowerCmp === 0 && upperCmp < 0) {
            return true;
        }
        if (lowerCmp > 0 && upperCmp === 0) {
            return true;
        }
        if (lowerCmp === 0 && upperCmp === 0) {
            return interval.lower.inclusive && interval.upper.inclusive;
        }
    }
    return false;
}
export function intersect(a, b) {
    const rangeA = normalize(a);
    const rangeB = normalize(b);
    const result = [];
    let i = 0;
    let j = 0;
    while (i < rangeA.length && j < rangeB.length) {
        const aInterval = rangeA[i];
        const bInterval = rangeB[j];
        if (upperLessThanLower(aInterval.upper, bInterval.lower)) {
            i += 1;
            continue;
        }
        if (upperLessThanLower(bInterval.upper, aInterval.lower)) {
            j += 1;
            continue;
        }
        const lower = maxLower(aInterval.lower, bInterval.lower);
        const upper = minUpper(aInterval.upper, bInterval.upper);
        if (!upperLessThanLower(upper, lower)) {
            result.push({ lower: cloneEndpoint(lower), upper: cloneEndpoint(upper) });
        }
        const upperCmp = compareUpper(aInterval.upper, bInterval.upper);
        if (upperCmp < 0) {
            i += 1;
        }
        else if (upperCmp > 0) {
            j += 1;
        }
        else {
            i += 1;
            j += 1;
        }
    }
    return normalize(result);
}
export function subtract(range, toRemove) {
    const source = normalize(range);
    const remove = normalize(toRemove);
    if (source.length === 0 || remove.length === 0) {
        return source;
    }
    const result = [];
    for (const interval of source) {
        let fragments = [cloneInterval(interval)];
        for (const removeInterval of remove) {
            if (upperLessThanLower(removeInterval.upper, interval.lower)) {
                continue;
            }
            if (upperLessThanLower(interval.upper, removeInterval.lower)) {
                continue;
            }
            const nextFragments = [];
            for (const fragment of fragments) {
                if (upperLessThanLower(fragment.upper, removeInterval.lower)) {
                    nextFragments.push(fragment);
                    continue;
                }
                if (upperLessThanLower(removeInterval.upper, fragment.lower)) {
                    nextFragments.push(fragment);
                    continue;
                }
                const leftUpper = {
                    v: { ...removeInterval.lower.v },
                    inclusive: !removeInterval.lower.inclusive,
                };
                const rightLower = {
                    v: { ...removeInterval.upper.v },
                    inclusive: !removeInterval.upper.inclusive,
                };
                const leftCandidate = {
                    lower: fragment.lower,
                    upper: leftUpper,
                };
                if (!upperLessThanLower(leftCandidate.upper, leftCandidate.lower) && !isIntervalEmpty(leftCandidate)) {
                    nextFragments.push(cloneInterval(leftCandidate));
                }
                const rightLowerBound = maxLower(fragment.lower, rightLower);
                const rightCandidate = {
                    lower: rightLowerBound,
                    upper: fragment.upper,
                };
                if (!upperLessThanLower(rightCandidate.upper, rightCandidate.lower) && !isIntervalEmpty(rightCandidate)) {
                    nextFragments.push(cloneInterval(rightCandidate));
                }
            }
            fragments = nextFragments;
            if (fragments.length === 0) {
                break;
            }
        }
        result.push(...fragments.map((fragment) => cloneInterval(fragment)));
    }
    return normalize(result);
}
export function isSubset(subset, superset) {
    return isEmpty(subtract(subset, superset));
}
function singletonInterval(version) {
    return {
        lower: { v: { ...version }, inclusive: true },
        upper: { v: { ...version }, inclusive: true },
    };
}
export function complement(range, universe) {
    const sortedUniverse = [...universe].map((v) => ({ ...v })).sort(compareSemVer);
    const missing = [];
    for (const version of sortedUniverse) {
        if (!contains(range, version)) {
            missing.push(singletonInterval(version));
        }
    }
    return normalize(missing);
}
export function toSingletonRange(version) {
    return [singletonInterval(version)];
}
export function fromVersions(versions) {
    if (versions.length === 0) {
        return [];
    }
    const intervals = versions.map((version) => singletonInterval(version));
    return normalize(intervals);
}
export function rangesEqual(a, b) {
    const left = normalize(a);
    const right = normalize(b);
    if (left.length !== right.length) {
        return false;
    }
    for (let i = 0; i < left.length; i += 1) {
        const la = left[i];
        const rb = right[i];
        if (compareSemVer(la.lower.v, rb.lower.v) !== 0 || la.lower.inclusive !== rb.lower.inclusive) {
            return false;
        }
        if (compareSemVer(la.upper.v, rb.upper.v) !== 0 || la.upper.inclusive !== rb.upper.inclusive) {
            return false;
        }
    }
    return true;
}
export function union(a, b) {
    return normalize([...a, ...b]);
}
export function isSingletonRange(range) {
    const normalized = normalize(range);
    if (normalized.length !== 1) {
        return false;
    }
    const interval = normalized[0];
    if (!interval.lower.inclusive || !interval.upper.inclusive) {
        return false;
    }
    return compareSemVer(interval.lower.v, interval.upper.v) === 0;
}
export function formatRange(range) {
    const normalized = normalize(range);
    if (normalized.length === 0) {
        return "<empty>";
    }
    return normalized
        .map((interval) => {
        const lowerComparator = interval.lower.inclusive ? ">=" : ">";
        const upperComparator = interval.upper.inclusive ? "<=" : "<";
        const lower = `${interval.lower.v.major}.${interval.lower.v.minor}.${interval.lower.v.patch}`;
        const upper = `${interval.upper.v.major}.${interval.upper.v.minor}.${interval.upper.v.patch}`;
        return `${lowerComparator}${lower} ${upperComparator}${upper}`;
    })
        .join(" || ");
}
export function getSingletonVersion(range) {
    const normalized = normalize(range);
    if (normalized.length !== 1) {
        return null;
    }
    const interval = normalized[0];
    if (!interval.lower.inclusive || !interval.upper.inclusive) {
        return null;
    }
    if (compareSemVer(interval.lower.v, interval.upper.v) !== 0) {
        return null;
    }
    return { ...interval.lower.v };
}
