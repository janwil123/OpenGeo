/*
 * OpenGeo — Open dynamic geometry application
 * Copyright (C) 2026 Jan Willemson
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */

/**
 * The dependency graph (DAG) at the heart of the kernel.
 *
 * An edge `from → to` means "from depends on to": whenever `to` changes,
 * `from` must be recomputed. Cycles are rejected at insertion time, so
 * `topologicalSort()` always yields a valid recomputation order in which
 * every node appears after all of its dependencies.
 */

/** Serialized graph state (nodes + edges), used by kernel snapshots. */
export interface GraphSnapshot {
  nodes: string[];
  edges: Array<[string, string]>;
}

export class DependencyGraph {
  /** node → nodes it depends on */
  private readonly dependencies = new Map<string, Set<string>>();
  /** node → nodes that depend on it */
  private readonly dependents = new Map<string, Set<string>>();

  addNode(id: string): void {
    if (!this.dependencies.has(id)) {
      this.dependencies.set(id, new Set());
      this.dependents.set(id, new Set());
    }
  }

  hasNode(id: string): boolean {
    return this.dependencies.has(id);
  }

  /** Remove all nodes and edges. */
  clear(): void {
    this.dependencies.clear();
    this.dependents.clear();
  }

  /** Serialize nodes and edges (for kernel snapshots). */
  toSnapshot(): GraphSnapshot {
    const nodes = [...this.dependencies.keys()];
    const edges: Array<[string, string]> = [];
    for (const [node, deps] of this.dependencies) {
      for (const dep of deps) edges.push([node, dep]);
    }
    return { nodes, edges };
  }

  /** Replace the graph contents with a snapshot (used by undo/redo). */
  restoreSnapshot(snap: GraphSnapshot): void {
    this.dependencies.clear();
    this.dependents.clear();
    for (const node of snap.nodes) this.addNode(node);
    for (const [from, to] of snap.edges) {
      this.dependencies.get(from)?.add(to);
      this.dependents.get(to)?.add(from);
    }
  }

  /** Remove a node and every edge touching it. */
  removeNode(id: string): void {
    for (const dep of this.dependencies.get(id) ?? []) {
      this.dependents.get(dep)?.delete(id);
    }
    for (const dependent of this.dependents.get(id) ?? []) {
      this.dependencies.get(dependent)?.delete(id);
    }
    this.dependencies.delete(id);
    this.dependents.delete(id);
  }

  /** Record that `from` depends on `to`. Throws on self-dependency or cycle. */
  addDependency(from: string, to: string): void {
    this.addNode(from);
    this.addNode(to);
    if (from === to) {
      throw new Error(`Dependency cycle: "${from}" cannot depend on itself`);
    }
    if (this.hasPath(to, from)) {
      throw new Error(
        `Dependency cycle: "${from}" already depends (transitively) on "${to}"`,
      );
    }
    this.dependencies.get(from)!.add(to);
    this.dependents.get(to)!.add(from);
  }

  removeDependency(from: string, to: string): void {
    this.dependencies.get(from)?.delete(to);
    this.dependents.get(to)?.delete(from);
  }

  /** Direct nodes `id` depends on. */
  dependenciesOf(id: string): string[] {
    return [...(this.dependencies.get(id) ?? [])];
  }

  /** Direct nodes that depend on `id`. */
  dependentsOf(id: string): string[] {
    return [...(this.dependents.get(id) ?? [])];
  }

  /** True if `target` is reachable from `start` by following dependency edges. */
  hasPath(start: string, target: string): boolean {
    if (start === target) return true;
    const seen = new Set<string>([start]);
    const queue: string[] = [start];
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const next of this.dependencies.get(current) ?? []) {
        if (next === target) return true;
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    return false;
  }

  /**
   * Kahn's algorithm: every node appears after all of its dependencies.
   * Throws if the graph contains a cycle (cannot happen when edges are only
   * added through {@link addDependency}, but kept as a safety net).
   */
  topologicalSort(): string[] {
    const pending = new Map<string, number>();
    for (const [node, deps] of this.dependencies) {
      pending.set(node, deps.size);
    }
    const ready = [...this.dependencies.keys()].filter((n) => pending.get(n) === 0);
    const result: string[] = [];
    while (ready.length > 0) {
      const node = ready.shift()!;
      result.push(node);
      for (const dependent of this.dependents.get(node) ?? []) {
        const remaining = (pending.get(dependent) ?? 0) - 1;
        pending.set(dependent, remaining);
        if (remaining === 0) ready.push(dependent);
      }
    }
    if (result.length !== this.dependencies.size) {
      throw new Error('Dependency graph contains a cycle');
    }
    return result;
  }

  /**
   * All transitive dependents of `id`, ordered so that dependencies are
   * recomputed before the objects that use them.
   */
  downstreamOf(id: string): string[] {
    const rank = new Map(this.topologicalSort().map((node, index) => [node, index]));
    const seen = new Set<string>();
    const stack: string[] = [...(this.dependents.get(id) ?? [])];
    while (stack.length > 0) {
      const node = stack.pop()!;
      if (seen.has(node)) continue;
      seen.add(node);
      stack.push(...(this.dependents.get(node) ?? []));
    }
    return [...seen].sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0));
  }
}

/**
 * The objects in their given (creation) order, except that every object
 * comes after the ones it depends on. The two differ once an object has been
 * redefined in terms of a newer one.
 */
export function inDependencyOrder<T extends { label: string; deps: string[] }>(objects: T[]): T[] {
  const byLabel = new Map(objects.map((object) => [object.label, object]));
  const done = new Set<T>();
  const visit = (object: T): void => {
    if (done.has(object)) return;
    done.add(object); // before the recursion; the graph has no cycles
    for (const dep of object.deps) {
      const target = byLabel.get(dep);
      if (target) visit(target);
    }
    result.push(object);
  };
  const result: T[] = [];
  objects.forEach(visit);
  return result;
}
