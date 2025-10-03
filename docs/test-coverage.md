# Test Coverage Analysis

## Coverage Map: Dart Reference vs Our Implementation

### ✅ Fully Covered Groups

#### 1. basicGraph (6/6 tests)
- ✅ "no dependencies" → [01_basic.spec.ts](solver/test/01_basic.spec.ts)
- ✅ "simple dependency tree" → [01_basic.spec.ts](solver/test/01_basic.spec.ts)
- ✅ "shared dependency with overlapping constraints" → [01_basic.spec.ts](solver/test/01_basic.spec.ts)
- ✅ "shared dependency where dependent version affects other dependencies" → [01_basic.spec.ts](solver/test/01_basic.spec.ts)
- ✅ "circular dependency" → [01_basic.spec.ts](solver/test/01_basic.spec.ts)
- ✅ "removed dependency" → [01_basic.spec.ts](solver/test/01_basic.spec.ts)

#### 2. rootDependency (2/3 tests)
- ✅ "with root source" → [04_root_dependency.spec.ts](solver/test/04_root_dependency.spec.ts)
- ✅ "with wrong version" → [04_root_dependency.spec.ts](solver/test/04_root_dependency.spec.ts)
- ❌ "with mismatched sources" - **Missing**

#### 3. withLockFile (5/5 tests)
- ✅ "with compatible locked dependency" → [07_lockfile.spec.ts](solver/test/07_lockfile.spec.ts)
- ✅ "with incompatible locked dependency" → [07_lockfile.spec.ts](solver/test/07_lockfile.spec.ts)
- ✅ "with unrelated locked dependency" → [07_lockfile.spec.ts](solver/test/07_lockfile.spec.ts)
- ✅ "unlocks dependencies to ensure new dependency is satisfied" → [07_lockfile.spec.ts](solver/test/07_lockfile.spec.ts)
- ✅ "produces a nice message for a locked dependency" → [07_lockfile.spec.ts](solver/test/07_lockfile.spec.ts)

### ⚠️ Partially Covered Groups

#### 4. devDependency (5/10 tests)
**Covered:**
- ✅ "includes root package's dev dependencies" → [06_dev_dependency.spec.ts](solver/test/06_dev_dependency.spec.ts)
- ✅ "includes dev dependency's transitive dependencies" → [06_dev_dependency.spec.ts](solver/test/06_dev_dependency.spec.ts)
- ✅ "ignores transitive dependency's dev dependencies" → [06_dev_dependency.spec.ts](solver/test/06_dev_dependency.spec.ts)
- ✅ "succeeds when both are satisfied" (combined in our test) → [06_dev_dependency.spec.ts](solver/test/06_dev_dependency.spec.ts)
- ✅ "fails when dev constraint cannot be satisfied" → [06_dev_dependency.spec.ts](solver/test/06_dev_dependency.spec.ts)

**Missing:**
- ❌ "fails when main dependency isn't satisfied"
- ❌ "fails when dev and main constraints are incompatible"
- ❌ "fails when dev and main sources are incompatible"
- ❌ "fails when dev and main descriptions are incompatible"
- ❌ One more scenario from Dart reference

#### 5. unsolvable (6/8 tests)
**Covered:**
- ✅ "no version that matches constraint" → [02_unsolvable.spec.ts](solver/test/02_unsolvable.spec.ts)
- ✅ "no version that matches combined constraint" → [02_unsolvable.spec.ts](solver/test/02_unsolvable.spec.ts)
- ✅ "disjoint constraints" → [02_unsolvable.spec.ts](solver/test/02_unsolvable.spec.ts)
- ✅ "no valid solution" → [02_unsolvable.spec.ts](solver/test/02_unsolvable.spec.ts)
- ✅ "no version that matches while backtracking" → [02_unsolvable.spec.ts](solver/test/02_unsolvable.spec.ts)
- ✅ "issue 18300" → [02_unsolvable.spec.ts](solver/test/02_unsolvable.spec.ts)

**Missing:**
- ❌ "mismatched descriptions"
- ❌ "mismatched sources"

#### 6. backtracking (9/15 tests - 60%)
**Covered:**
- ✅ "circular dependency on older version" → [05_backtracking.spec.ts](solver/test/05_backtracking.spec.ts)
- ✅ "diamond dependency graph" → [05_backtracking.spec.ts](solver/test/05_backtracking.spec.ts)
- ✅ "backjumps after a partial satisfier" → [05_backtracking.spec.ts](solver/test/05_backtracking.spec.ts)
- ✅ "rolls back leaf versions first" → [05_backtracking.spec.ts](solver/test/05_backtracking.spec.ts)
- ✅ "simple transitive" → [05_backtracking.spec.ts](solver/test/05_backtracking.spec.ts)
- ✅ "backjump to nearer unsatisfied package" → [05_backtracking.spec.ts](solver/test/05_backtracking.spec.ts)
- ✅ "traverse into package with fewer versions first" → [05_backtracking.spec.ts](solver/test/05_backtracking.spec.ts) *
- ✅ "backjump past failed package on disjoint constraint" → [05_backtracking.spec.ts](solver/test/05_backtracking.spec.ts)
- ✅ "finds solution with less strict constraint" → [05_backtracking.spec.ts](solver/test/05_backtracking.spec.ts)

\* *Note: Finds valid solution but not identical to Dart due to missing "fewer versions first" heuristic*

**Missing (6 tests):**
- ❌ "branching error reporting"
- ❌ "successful backjump to conflicting source"
- ❌ "successful backjump to conflicting description"
- ❌ "failing backjump to conflicting source"
- ❌ "failing backjump to conflicting description"
- ❌ "complex backtrack"

### ❌ Not Covered Groups

#### 7. badSource (0/5 tests)
- ❌ "fail if the root package has a bad source in dep"
- ❌ "fail if the root package has a bad source in dev dep"
- ❌ "fail if all versions have bad source in dep"
- ❌ "ignore versions with bad source in dep"
- ❌ "reports a nice error across a collapsed cause"

#### 8. dartSdkConstraint (0/7 tests)
- ❌ "root matches SDK"
- ❌ "root does not match SDK"
- ❌ "dependency does not match SDK"
- ❌ "transitive dependency does not match SDK"
- ❌ "selects a dependency version that allows the SDK"
- ❌ "selects a transitive dependency version that allows the SDK"
- ❌ "selects a dependency version that allows a transitive dependency that allows the SDK"

#### 9. sdkConstraint (0/11+ tests)
- All Flutter SDK, Fuchsia SDK, and multi-SDK constraint tests

#### 10. prerelease (0/~10 tests)
- All pre-release version handling tests

#### 11. override - Partial Basic Coverage (4/~15 tests)
**Basic coverage in [09_override.spec.ts](solver/test/09_override.spec.ts):**
- ✅ Basic override constraint matching
- ✅ Transitive dependency override
- ✅ Override/lock conflict
- ✅ No matching version with override

**Missing:**
- ❌ Override with bad sources
- ❌ Override with SDK constraints
- ❌ pubspec_overrides.yaml precedence
- ❌ Multiple override layers
- ❌ Override error reporting edge cases

#### 12. downgrade - Partial Basic Coverage (2/~5 tests)
**Basic coverage in [10_downgrade.spec.ts](solver/test/10_downgrade.spec.ts):**
- ✅ Selects lowest matching version
- ✅ Respects dependency constraints

**Missing:**
- ❌ Downgrade with pre-release versions
- ❌ Complex downgrade scenarios
- ❌ Downgrade error reporting

## Summary Statistics

| Category | Covered | Total | % Complete |
|----------|---------|-------|------------|
| Basic Resolution | 6 | 6 | 100% |
| Root Dependency | 2 | 3 | 67% |
| Lockfile | 5 | 5 | 100% |
| Dev Dependency | 5 | 10 | 50% |
| Unsolvable | 6 | 8 | 75% |
| Backtracking | 9 | 15 | 60% |
| Bad Source | 0 | 5 | 0% |
| SDK Constraints | 0 | 18+ | 0% |
| Prerelease | 0 | 10+ | 0% |
| Override | 4 | 15+ | 27% |
| Downgrade | 2 | 5+ | 40% |
| **TOTAL** | **44** | **~100** | **~44%** |

## Priority for Next Implementation

### High Priority (Core Algorithm Coverage)
1. **Backtracking Suite Expansion** - 11 missing tests covering advanced conflict resolution
2. **Dev Dependency Edge Cases** - 5 missing tests for source/constraint conflicts
3. **Bad Source Handling** - 5 tests for invalid package sources

### Medium Priority (Feature Completeness)
4. **Unsolvable Edge Cases** - 2 missing tests (mismatched descriptions/sources)
5. **Root Dependency** - 1 missing test (mismatched sources)
6. **Override Expansion** - ~11 missing tests for advanced override scenarios
7. **Downgrade Expansion** - ~3 missing tests

### Low Priority (Platform-Specific Features)
8. **SDK Constraints** - Requires SDK version tracking infrastructure
9. **Prerelease Handling** - Requires prerelease version parsing and preference logic

## Recommended Next Steps

1. Start with **backtracking suite expansion** (05_backtracking.spec.ts) - these test core algorithm robustness
2. Add **bad source tests** (new 11_bad_source.spec.ts) - currently no error handling for invalid sources
3. Complete **dev dependency edge cases** (06_dev_dependency.spec.ts) - test source/constraint conflict detection
4. Add remaining **unsolvable cases** (02_unsolvable.spec.ts) - description/source mismatch scenarios
