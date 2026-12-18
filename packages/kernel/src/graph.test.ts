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

import { describe, expect, it } from 'vitest';
import { DependencyGraph } from './graph.js';

describe('DependencyGraph', () => {
  it('adds and removes nodes', () => {
    const g = new DependencyGraph();
    g.addNode('a');
    expect(g.hasNode('a')).toBe(true);
    g.removeNode('a');
    expect(g.hasNode('a')).toBe(false);
  });

  describe('snapshot/restore', () => {
    it('round-trips nodes (including isolated ones) and edges', () => {
      const g = new DependencyGraph();
      g.addNode('isolated');
      g.addDependency('b', 'a');
      g.addDependency('c', 'b');
      const restored = new DependencyGraph();
      restored.restoreSnapshot(g.toSnapshot());
      expect(restored.hasNode('isolated')).toBe(true);
      expect(restored.dependenciesOf('b')).toEqual(['a']);
      expect(restored.dependenciesOf('c')).toEqual(['b']);
      expect(restored.dependentsOf('a')).toEqual(['b']);
      expect(restored.topologicalSort()).toHaveLength(4); // isolated, a, b, c
    });

    it('clear removes everything', () => {
      const g = new DependencyGraph();
      g.addDependency('b', 'a');
      g.clear();
      expect(g.hasNode('a')).toBe(false);
      expect(g.hasNode('b')).toBe(false);
      expect(g.topologicalSort()).toEqual([]);
    });
  });

  it('records dependencies in both directions', () => {
    const g = new DependencyGraph();
    g.addDependency('line', 'pointA');
    g.addDependency('line', 'pointB');
    expect(g.dependenciesOf('line')).toEqual(['pointA', 'pointB']);
    expect(g.dependentsOf('pointA')).toEqual(['line']);
    expect(g.dependenciesOf('pointA')).toEqual([]);
  });

  it('removes a node together with all its edges', () => {
    const g = new DependencyGraph();
    g.addDependency('b', 'a');
    g.addDependency('c', 'b');
    g.removeNode('b');
    expect(g.dependenciesOf('c')).toEqual([]);
    expect(g.dependentsOf('a')).toEqual([]);
  });

  it('rejects self-dependency', () => {
    const g = new DependencyGraph();
    expect(() => g.addDependency('a', 'a')).toThrow(/cycle/i);
  });

  it('rejects edges that would create a cycle', () => {
    const g = new DependencyGraph();
    g.addDependency('b', 'a');
    g.addDependency('c', 'b');
    // c → a would close the cycle a ← b ← c ← a
    expect(() => g.addDependency('a', 'c')).toThrow(/cycle/i);
    // The graph is unchanged after the rejected edge.
    expect(g.dependenciesOf('a')).toEqual([]);
  });

  it('allows diamond dependencies (not a cycle)', () => {
    const g = new DependencyGraph();
    g.addDependency('d', 'b');
    g.addDependency('d', 'c');
    g.addDependency('b', 'a');
    g.addDependency('c', 'a');
    expect(g.topologicalSort()).toHaveLength(4);
  });

  describe('topologicalSort', () => {
    it('orders every node after its dependencies', () => {
      const g = new DependencyGraph();
      g.addNode('root');
      g.addDependency('mid', 'root');
      g.addDependency('leaf', 'mid');
      g.addNode('isolated');
      const order = g.topologicalSort();
      expect(order.indexOf('root')).toBeLessThan(order.indexOf('mid'));
      expect(order.indexOf('mid')).toBeLessThan(order.indexOf('leaf'));
      expect(order).toContain('isolated');
      expect(order).toHaveLength(4);
    });
  });

  describe('downstreamOf', () => {
    it('returns transitive dependents in recomputation order', () => {
      // root ← mid ← leaf, root ← leaf2 (diamond)
      const g = new DependencyGraph();
      g.addDependency('mid', 'root');
      g.addDependency('leaf', 'mid');
      g.addDependency('leaf2', 'root');
      const downstream = g.downstreamOf('root');
      expect([...downstream].sort()).toEqual(['leaf', 'leaf2', 'mid']);
      // mid must be recomputed before leaf (leaf depends on mid).
      expect(downstream.indexOf('mid')).toBeLessThan(downstream.indexOf('leaf'));
    });

    it('returns an empty list for leaf nodes', () => {
      const g = new DependencyGraph();
      g.addNode('leaf');
      expect(g.downstreamOf('leaf')).toEqual([]);
    });

    it('does not include the root itself', () => {
      const g = new DependencyGraph();
      g.addDependency('b', 'a');
      expect(g.downstreamOf('a')).toEqual(['b']);
    });
  });

  describe('hasPath', () => {
    it('follows dependency edges', () => {
      const g = new DependencyGraph();
      g.addDependency('b', 'a');
      g.addDependency('c', 'b');
      expect(g.hasPath('c', 'a')).toBe(true);
      expect(g.hasPath('a', 'c')).toBe(false);
      expect(g.hasPath('a', 'a')).toBe(true);
    });
  });
});