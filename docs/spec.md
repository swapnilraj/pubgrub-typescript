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

- ✅ **12 / 14 tests passing** (86% pass rate)

### Passing Tests:
  - ✅ All 3 unsolvable cases
  - ✅ Basic resolution: no dependencies, simple tree, shared dependencies, circular, shared where version affects deps
  - ✅ Backtracking: circular dependency on older version, diamond dependency graph, backjumps after partial satisfier

### Failing Tests:
  - ❌ `basic resolution > removed dependency`
  - ❌ `backtracking > rolls back leaf versions first`

## Remaining Issues

Both failing tests follow the same pattern:

1. Solver decides a version (e.g., bar@2.0.0)
2. This transitively requires an impossible constraint (e.g., qux@1.0.0 when only qux@2.0.0 exists)
3. Conflict correctly resolved, learns incomp like `{bar@2.0.0, ¬qux@1.0.0}`
4. Backjumps to DL 0
5. **Problem**: Learned incomp should propagate to narrow bar's range, but secondary conflict occurs instead

### Root Cause

For negative term `¬qux@1.0.0` when qux unassigned and only qux@2.0.0 exists:
- Term means "qux NOT in {1.0.0}"
- Since qux can only be 2.0.0, this is automatically satisfied
- Implementation returns "satisfied" allowing propagation on other term
- But this triggers unexpected secondary conflicts after propagation
