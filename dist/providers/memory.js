import { compareSemVer } from "../semver/compare.js";
import { normalize } from "../semver/range.js";
function cloneSemVer(version) {
    return {
        major: version.major,
        minor: version.minor,
        patch: version.patch,
        prerelease: version.prerelease ? [...version.prerelease] : undefined,
        build: version.build ? [...version.build] : undefined,
    };
}
function cloneRangeMap(map) {
    if (!map) {
        return {};
    }
    const result = {};
    for (const [name, range] of Object.entries(map)) {
        if (Array.isArray(range)) {
            result[name] = {
                range: range.map((interval) => ({
                    lower: { v: cloneSemVer(interval.lower.v), inclusive: interval.lower.inclusive },
                    upper: { v: cloneSemVer(interval.upper.v), inclusive: interval.upper.inclusive },
                })),
            };
        }
        else {
            result[name] = {
                range: range.range.map((interval) => ({
                    lower: { v: cloneSemVer(interval.lower.v), inclusive: interval.lower.inclusive },
                    upper: { v: cloneSemVer(interval.upper.v), inclusive: interval.upper.inclusive },
                })),
                source: range.source,
            };
        }
    }
    return result;
}
function findEntry(registry, pkg, version) {
    const entries = registry[pkg];
    if (!entries) {
        return undefined;
    }
    return entries.find((entry) => entry.version.major === version.major &&
        entry.version.minor === version.minor &&
        entry.version.patch === version.patch &&
        JSON.stringify(entry.version.prerelease ?? []) === JSON.stringify(version.prerelease ?? []));
}
export class MemoryProvider {
    registry;
    constructor(registry) {
        this.registry = registry;
    }
    async availableVersions(pkg) {
        const entries = this.registry[pkg] ?? [];
        return entries
            .map((entry) => cloneSemVer(entry.version))
            .sort((a, b) => compareSemVer(b, a));
    }
    async dependenciesOf(pkg, version, _ctx) {
        const entry = findEntry(this.registry, pkg, version);
        if (!entry) {
            throw new Error(`Unknown package version ${pkg}@${version.major}.${version.minor}.${version.patch}`);
        }
        const deps = cloneRangeMap(entry.dependencies);
        for (const value of Object.values(deps)) {
            value.range = normalize(value.range);
        }
        return deps;
    }
    async isYanked(pkg, version) {
        const entry = findEntry(this.registry, pkg, version);
        return entry?.yanked ?? false;
    }
}
