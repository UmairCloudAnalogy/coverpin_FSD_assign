import {
  DependencyCycleError,
  MissingPrerequisiteError,
  RuleConfigurationError,
} from '../../common/errors/domain.error';

export interface DependencyNode {
  code: string;
  prerequisites: readonly string[];
}

/**
 * Directed acyclic graph of permit dependencies. An edge `A -> B` means
 * "A requires B to be approved first". Input order is preserved and used as a
 * tie-breaker so results (topological order, cycle reports) are deterministic.
 */
export class DependencyGraph {
  private readonly order: string[] = [];
  private readonly prereqs = new Map<string, string[]>();
  private readonly dependents = new Map<string, string[]>();

  constructor(nodes: readonly DependencyNode[]) {
    for (const node of nodes) {
      if (this.prereqs.has(node.code)) {
        throw new RuleConfigurationError(`Duplicate permit '${node.code}' in dependency graph`, {
          code: node.code,
        });
      }
      this.order.push(node.code);
      this.prereqs.set(node.code, [...new Set(node.prerequisites)]);
      this.dependents.set(node.code, []);
    }
    for (const [code, pres] of this.prereqs) {
      for (const p of pres) this.dependents.get(p)?.push(code);
    }
  }

  /** Builds the graph and throws if it has unresolvable prerequisites or cycles. */
  static validated(nodes: readonly DependencyNode[]): DependencyGraph {
    const graph = new DependencyGraph(nodes);
    graph.validate();
    return graph;
  }

  get codes(): readonly string[] {
    return this.order;
  }

  has(code: string): boolean {
    return this.prereqs.has(code);
  }

  prerequisitesOf(code: string): readonly string[] {
    return this.prereqs.get(code) ?? [];
  }

  dependentsOf(code: string): readonly string[] {
    return this.dependents.get(code) ?? [];
  }

  /** All permits that directly or indirectly depend on `code`. */
  transitiveDependentsOf(code: string): string[] {
    const seen = new Set<string>();
    const stack = [...this.dependentsOf(code)];
    while (stack.length) {
      const next = stack.pop()!;
      if (seen.has(next)) continue;
      seen.add(next);
      stack.push(...this.dependentsOf(next));
    }
    return this.order.filter((c) => seen.has(c));
  }

  findMissingPrerequisites(): Array<{ permit: string; prerequisite: string }> {
    const missing: Array<{ permit: string; prerequisite: string }> = [];
    for (const code of this.order) {
      for (const p of this.prereqs.get(code)!) {
        if (!this.prereqs.has(p)) missing.push({ permit: code, prerequisite: p });
      }
    }
    return missing;
  }

  /**
   * Depth-first search with white/grey/black colouring. Returns the first cycle
   * found as a closed path, e.g. ['A', 'B', 'C', 'A'] (A requires B requires C
   * requires A), or null when the graph is acyclic. Missing nodes are ignored.
   */
  findCycle(): string[] | null {
    const WHITE = 0;
    const GREY = 1;
    const BLACK = 2;
    const colour = new Map<string, number>(this.order.map((c) => [c, WHITE]));
    const path: string[] = [];

    const dfs = (code: string): string[] | null => {
      colour.set(code, GREY);
      path.push(code);
      for (const p of this.prereqs.get(code)!) {
        if (!this.prereqs.has(p)) continue;
        const c = colour.get(p);
        if (c === GREY) return [...path.slice(path.indexOf(p)), p];
        if (c === WHITE) {
          const found = dfs(p);
          if (found) return found;
        }
      }
      path.pop();
      colour.set(code, BLACK);
      return null;
    };

    for (const code of this.order) {
      if (colour.get(code) === WHITE) {
        const cycle = dfs(code);
        if (cycle) return cycle;
      }
    }
    return null;
  }

  validate(): void {
    const missing = this.findMissingPrerequisites();
    if (missing.length) throw new MissingPrerequisiteError(missing);
    const cycle = this.findCycle();
    if (cycle) throw new DependencyCycleError(cycle);
  }

  /**
   * Kahn's algorithm processed in waves: every permit whose prerequisites are
   * satisfied is emitted (in input order) before moving to the next wave, so
   * prerequisites always precede dependents and the order reads level by level.
   */
  topologicalOrder(): string[] {
    this.validate();
    const remaining = new Map(this.order.map((c) => [c, this.prereqs.get(c)!.length]));
    const result: string[] = [];
    while (result.length < this.order.length) {
      const wave = this.order.filter((c) => remaining.get(c) === 0);
      // Unreachable after validate(), but guards against future refactors.
      if (wave.length === 0) throw new DependencyCycleError(this.findCycle() ?? []);
      for (const code of wave) {
        remaining.set(code, -1);
        result.push(code);
      }
      for (const code of wave) {
        for (const d of this.dependents.get(code)!) remaining.set(d, remaining.get(d)! - 1);
      }
    }
    return result;
  }

  /** Groups permits into "waves" that can be processed in parallel. */
  parallelLevels(): string[][] {
    const level = new Map<string, number>();
    for (const code of this.topologicalOrder()) {
      const pres = this.prereqs.get(code)!;
      level.set(code, pres.length ? Math.max(...pres.map((p) => level.get(p)!)) + 1 : 0);
    }
    const levels: string[][] = [];
    for (const code of this.order) (levels[level.get(code)!] ??= []).push(code);
    return levels;
  }
}
