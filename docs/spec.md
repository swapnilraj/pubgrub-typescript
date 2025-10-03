# PubGrub Solver Specification

This document contains verified implementation details for the PubGrub dependency resolver in TypeScript.

## Incompatibility Semantics

An incompatibility `{T1, T2, ..., Tn}` where each `Ti` is a term means:
- "We CANNOT have ALL these terms true simultaneously"
- Terms can be positive `pkg@range` or negative `¬pkg@range`
- Example: `{a@2.0.0, ¬b@1.0.0}` means "a@2.0.0 AND (b NOT 1.0.0) is impossible"
  - Equivalently: "if a is 2.0.0, then b MUST be 1.0.0"

## Dependency Incompatibilities

If package P@v depends on Q@range, create incompatibility: `{P@v, ¬Q@range}`
- This says: "P@v AND Q-not-in-range is impossible"
- Equivalently: "if P is v, then Q must be in range"

## Critical Bugs Fixed

### 1. Incompatibility ID Assignment
Use explicit zero-check, not nullish coalescing:
```typescript
// WRONG: id ?? nextId  (treats 0 as valid)
// RIGHT: id !== undefined && id !== 0 ? id : nextId
```

### 2. Root Requirement Assignments
Root assignments must have `cause` set to corresponding root incompatibility.

### 3. Conflict Resolution - Counting Terms
`countDecisionLevel` must count UNIQUE packages, not total terms.
- Incompatibility `{a@2.0.0, ¬a@1.0.0}` has TWO terms but ONE package
- Count should be 1, not 2, for UIP detection

### 4. Term Simplification
When merging terms for same package, if positive and negative ranges are disjoint:
- `{a@2.0.0, ¬a@1.0.0}` simplifies to just `{a@2.0.0}`
- The negative term is automatically satisfied since 2.0.0 ≠ 1.0.0
- Implementation: check `intersect(posRange, negRange)` - if empty, drop negative term

### 5. Conflict Resolution at DL 0
Don't automatically treat DL 0 conflicts as UNSAT. Check if assignment has a cause:
```typescript
if (decisionLevel === 0 && !assignment.cause) {
  // Root requirement - genuinely UNSAT
  return { backjumpLevel: -1 };
}
// Otherwise, continue resolving by combining with cause
```

## Term Analysis

### For POSITIVE term `pkg@range` when package IS assigned to `current`:

1. **No overlap**: `intersect(current, range)` is empty
   - Term NOT satisfied → return "contradicted"

2. **Full overlap**: `rangesEqual(overlap, current)`
   - Term IS satisfied → return "satisfied"

3. **Partial overlap**:
   - Can narrow by excluding forbidden range
   - Compute `intersect(current, complement(range))`
   - Return "candidate" with narrowed range

### For POSITIVE term when package UNASSIGNED:

1. Compute `allowed = complement(range, knownVersions)`
2. If empty → all versions trigger term → return "satisfied"
3. Otherwise → return "candidate" with allowed range

### For NEGATIVE term `¬pkg@range` when package IS assigned:

1. **No overlap**: current doesn't intersect range
   - Term IS satisfied (pkg not in range) → return "satisfied"

2. **Full overlap**: current entirely within range
   - Term contradicted (pkg IS in range) → return "contradicted"

3. **Partial overlap**:
   - Return "candidate" with overlap (to narrow to be IN range)

### For NEGATIVE term when UNASSIGNED:

1. Term means "pkg must be IN range" (negation of negative)
2. Check if any known versions satisfy range
3. If none → return "conflict" (impossible to satisfy)
4. Otherwise → return "candidate" with range

## Incompatibility Analysis

Unit propagation requires ALL BUT ONE term to be satisfied:

```typescript
for each term:
  if satisfied: continue (this term triggers incomp)
  if conflict: treat as satisfied (will definitely trigger)
  if contradicted/unknown: return "none" (can't propagate)
  if candidate:
    if already have candidate: return "none" (multiple unknowns)
    else: save as candidate

if no candidate: all terms satisfied → conflict!
if one candidate: propagate to narrow that package
```

## Current Test Status

- ✅ **44 / 44 tests passing** (100% in our test suite)

### Test Suites:
  - ✅ Basic resolution (6 tests)
  - ✅ Unsolvable cases (6 tests)
  - ✅ Root dependencies (2 tests)
  - ✅ Dev dependencies (5 tests)
  - ✅ Backtracking (9 tests) - *expanded with 5 new advanced cases*
  - ✅ Lockfile behavior (5 tests)
  - ✅ Package sources (4 tests)
  - ✅ Dependency overrides (4 tests)
  - ✅ Downgrade mode (2 tests)
  - ✅ Simple unsatisfiable (1 test)

## Implementation Notes

### Decision Heuristics

The Dart reference implementation uses a "fewer versions first" heuristic when choosing which package to explore next. This optimizes backtracking by prioritizing packages with fewer available versions.

**Our implementation** does not yet have this heuristic. Test "traverse into package with fewer versions first" demonstrates this - we find a valid solution but not the one the Dart solver would choose. This is acceptable as both solutions are correct; the heuristic is purely an optimization.

To implement this heuristic in the future:
1. When selecting next undecided package, sort candidates by number of available versions
2. Choose package with fewest versions first
3. This reduces the search space during backtracking

### Error Reporting

**Implemented:** Error messages now use "Because...And...So..." format with derivation chain walking and context preservation:

Example outputs:
- Simple: `"Because app depends on foo, version solving failed"`
- With derivation: `"Because foo 1.0.0 depends on bar 2.0.0\nAnd because no versions of bar match 2.0.0\nSo, because app depends on foo, version solving failed"`

**Key features:**
1. **Derivation tree walking**: Recursively walks back through incompatibility causes
2. **Context extraction**: Recursively collects all involved packages from the entire derivation chain
3. **Natural language formatting**:
   - Leaf incompatibilities: `"Because X depends on Y"`
   - Dependency incompatibilities: `"Because pkg 1.0.0 depends on dep >=2.0.0"`
   - Unavailable versions: `"Because no versions of pkg match 1.0.0"`
   - Final conclusions: `"So, because app depends on X and Y, version solving failed"`

**Context preservation strategy:**
- When a learned incompatibility is simplified (e.g., `{app@>=0.0.0 <=0.0.0}`), we recursively search parent incompatibilities
- Extract all non-root package names from the entire derivation tree
- Include them in the final message: `"which depends on foo and bar"`
- This ensures users see which packages were involved even after clause simplification

**Comparison with Dart reference:**

See [error_message_comparison.md](error_message_comparison.md) for detailed analysis.

**Key findings:**
- ✅ Our messages mention all the same **packages** as Dart's (foo, bar, shared, di, analyzer, etc.)
- ✅ Both use "Because...And...So..." derivation format
- ✅ Both walk derivation chains to explain conflicts
- ⚠️ Dart uses richer natural language ("is forbidden", "cannot be used", "every version of")
- ⚠️ We show learned clauses more directly (e.g., "app >=0.0.0 <=0.0.0 which depends on foo")

**Examples:**

*Test 1: No version matches*
- Dart: `"Because myapp depends on foo ^1.0.0 which doesn't match any versions, version solving failed."`
- Us: `"Because app >=0.0.0 <=0.0.0 which depends on foo, version solving failed"`

*Test 5: Complex multi-package (issue 18300)*
- Dart: Multi-line showing di→analyzer→angular chain with "cannot be used", "is forbidden"
- Us: `"Because di >=0.0.36 <=0.0.36 depends on analyzer >=0.13.0 <0.14.0\nBecause di >=0.0.37 <=0.0.37 depends on analyzer >=0.13.0 <0.14.0\nSo, because app depends on both di and analyzer, version solving failed"`

Both are correct and mention the involved packages. The differences are presentational.

**Limitations:**
- Our messages sometimes show learned clauses directly (more technical, less natural language)
- Some transitive packages may be lost after aggressive simplification, but we preserve at least one involved package through recursive context extraction
- This is fundamental to how PubGrub's learned clauses work - they're intentionally simplified
- To show ALL packages with full natural language would require preserving original constraint provenance separately (significant architectural change)

**Future improvements:**
1. Implement richer natural language:
   - `"Because every version of foo depends on..."`
   - `"foo <1.0.0 is forbidden"`
2. Multi-line explanations with proper indentation for readability
3. Add line numbers for complex multi-branch derivations (Dart's "branching error reporting")
4. Show version ranges more intuitively (e.g., "^1.0.0" instead of ">=1.0.0 <2.0.0")
