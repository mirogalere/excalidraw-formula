import { describe, expect, it } from "vitest";
import { DepGraph } from "../src/graph/depGraph.js";

describe("DepGraph", () => {
  it("yields topological order for a DAG", () => {
    const g = new DepGraph<string>();
    g.addEdge("a", "b"); // a depends on b
    g.addEdge("b", "c"); // b depends on c
    const { order, cycles } = g.topologicalSort();
    expect(cycles.size).toBe(0);
    // c must come before b, b before a
    expect(order.indexOf("c")).toBeLessThan(order.indexOf("b"));
    expect(order.indexOf("b")).toBeLessThan(order.indexOf("a"));
  });

  it("detects a 2-cycle", () => {
    const g = new DepGraph<string>();
    g.addEdge("a", "b");
    g.addEdge("b", "a");
    const { cycles } = g.topologicalSort();
    expect(cycles.has("a")).toBe(true);
    expect(cycles.has("b")).toBe(true);
  });

  it("detects a 3-cycle", () => {
    const g = new DepGraph<string>();
    g.addEdge("a", "b");
    g.addEdge("b", "c");
    g.addEdge("c", "a");
    const { cycles } = g.topologicalSort();
    expect(cycles.size).toBe(3);
  });

  it("detects self-loop", () => {
    const g = new DepGraph<string>();
    g.addEdge("a", "a");
    const { cycles } = g.topologicalSort();
    expect(cycles.has("a")).toBe(true);
  });

  it("non-cycle nodes remain orderable when graph has a partial cycle", () => {
    const g = new DepGraph<string>();
    g.addEdge("x", "y"); // independent path
    g.addEdge("a", "b");
    g.addEdge("b", "a"); // cycle
    const { order, cycles } = g.topologicalSort();
    expect(cycles.has("x")).toBe(false);
    expect(cycles.has("y")).toBe(false);
    expect(cycles.has("a")).toBe(true);
    expect(cycles.has("b")).toBe(true);
    expect(order.indexOf("y")).toBeLessThan(order.indexOf("x"));
  });
});
