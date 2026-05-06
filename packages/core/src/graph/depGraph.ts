// Tarjan's strongly connected components.
// Used to detect cycles AND yield a topological order in O(V + E).

export interface SCCResult<N> {
  // Order of nodes in reverse topological order (consumers come AFTER producers
  // when we iterate the result. We expose `order` already topo-sorted: a node
  // is emitted after all its dependencies.)
  order: N[];
  // Map from node -> list of cycle members (size > 1 means it's part of a real
  // cycle; size 1 with self-edge also flagged).
  cycles: Map<N, N[]>;
}

export class DepGraph<N> {
  private edges = new Map<N, Set<N>>();

  addNode(n: N): void {
    if (!this.edges.has(n)) this.edges.set(n, new Set());
  }

  addEdge(consumer: N, producer: N): void {
    this.addNode(consumer);
    this.addNode(producer);
    this.edges.get(consumer)!.add(producer);
  }

  nodes(): N[] {
    return [...this.edges.keys()];
  }

  successors(n: N): N[] {
    return [...(this.edges.get(n) ?? [])];
  }

  // Tarjan SCC. Returns SCCs in reverse topological order (each SCC is emitted
  // after all the SCCs it depends on — wait, Tarjan emits them in reverse).
  computeSCCs(): N[][] {
    let index = 0;
    const stack: N[] = [];
    const onStack = new Set<N>();
    const idx = new Map<N, number>();
    const low = new Map<N, number>();
    const sccs: N[][] = [];

    const strongconnect = (v: N): void => {
      idx.set(v, index);
      low.set(v, index);
      index++;
      stack.push(v);
      onStack.add(v);

      for (const w of this.edges.get(v) ?? []) {
        if (!idx.has(w)) {
          strongconnect(w);
          low.set(v, Math.min(low.get(v)!, low.get(w)!));
        } else if (onStack.has(w)) {
          low.set(v, Math.min(low.get(v)!, idx.get(w)!));
        }
      }

      if (low.get(v) === idx.get(v)) {
        const scc: N[] = [];
        // eslint-disable-next-line no-constant-condition
        while (true) {
          const w = stack.pop()!;
          onStack.delete(w);
          scc.push(w);
          if (w === v) break;
        }
        sccs.push(scc);
      }
    };

    for (const v of this.edges.keys()) {
      if (!idx.has(v)) strongconnect(v);
    }

    // Tarjan emits SCCs in reverse topological order, so producers come first.
    // We reverse so consumers come last (suitable for evaluation).
    return sccs.reverse();
  }

  // Returns a topological order. Each returned node has no dependencies (or
  // its dependencies appear earlier). Members of a cycle appear in the cycles
  // map; they are still present in `order` but should be skipped/marked CYCLE.
  topologicalSort(): SCCResult<N> {
    const sccs = this.computeSCCs();
    const cycles = new Map<N, N[]>();
    const order: N[] = [];
    // Iterate from leaves (producers) to roots (consumers): reverse the array
    // returned by computeSCCs (which is already producers-first after reverse
    // above? Let's re-check).
    // computeSCCs returns SCCs ordered such that earlier SCCs depend on later
    // ones (after reverse, earlier = consumers-first). For topo order we want
    // producers first, i.e. the reverse of consumers-first.
    const inTopoOrder = [...sccs].reverse();
    for (const scc of inTopoOrder) {
      const isCycle =
        scc.length > 1 ||
        (scc.length === 1 && this.edges.get(scc[0]!)?.has(scc[0]!));
      if (isCycle) {
        for (const n of scc) cycles.set(n, scc);
      }
      for (const n of scc) order.push(n);
    }
    return { order, cycles };
  }
}
