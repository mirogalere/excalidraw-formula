import { describe, expect, it } from "vitest";
import { process } from "../src/engine.js";
import { Scene, SceneElement } from "../src/types.js";

function container(
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
): SceneElement {
  return {
    kind: "container",
    shape: "rectangle",
    id,
    bbox: { x, y, width: w, height: h },
  };
}

function text(
  id: string,
  body: string,
  x: number,
  y: number,
  containerId: string | null = null,
): SceneElement {
  return {
    kind: "text",
    id,
    text: body,
    source: body,
    containerId,
    bbox: { x, y, width: 50, height: 20 },
  };
}

function scene(elements: SceneElement[]): Scene {
  return { elements, editingTextId: null };
}

describe("engine — acceptance criteria", () => {
  it("AC1: a=2, b=3 in a container, =$a+$b → 5", () => {
    const s = scene([
      container("R", 0, 0, 200, 200),
      text("ta", "a = 2", 10, 10),
      text("tb", "b = 3", 10, 40),
      text("tf", "=$a+$b", 10, 70),
    ]);
    const out = process(s);
    expect(out.results.get("tf")?.displayText).toBe("5");
  });

  it("AC2: changing a recomputes the formula", () => {
    const s1 = scene([
      container("R", 0, 0, 200, 200),
      text("ta", "a = 2", 10, 10),
      text("tb", "b = 3", 10, 40),
      text("tf", "=$a+$b", 10, 70),
    ]);
    const out1 = process(s1);
    expect(out1.results.get("tf")?.displayText).toBe("5");

    const s2 = scene([
      container("R", 0, 0, 200, 200),
      text("ta", "a = 10", 10, 10),
      text("tb", "b = 3", 10, 40),
      text("tf", "=$a+$b", 10, 70),
    ]);
    const out2 = process(s2);
    expect(out2.results.get("tf")?.displayText).toBe("13");
  });

  it("AC3: editing mode shows source", () => {
    const s = scene([
      container("R", 0, 0, 200, 200),
      text("ta", "a = 2", 10, 10),
      text("tb", "b = 3", 10, 40),
      text("tf", "=$a+$b", 10, 70),
    ]);
    const editingScene: Scene = { ...s, editingTextId: "tf" };
    const out = process(editingScene);
    expect(out.results.get("tf")?.displayText).toBe("=$a+$b");
  });

  it("AC4: formula moved out of scope → #REF", () => {
    const s = scene([
      container("R", 0, 0, 100, 100),
      text("ta", "a = 2", 10, 10),
      text("tb", "b = 3", 10, 40),
      // Outside R:
      text("tf", "=$a+$b", 500, 500),
    ]);
    const out = process(s);
    expect(out.results.get("tf")?.displayText).toContain("#REF");
  });

  it("AC5: shadowing — inner scope wins", () => {
    const s = scene([
      // Big container
      container("BIG", 0, 0, 400, 400),
      // Small container nested inside BIG
      container("SMALL", 50, 50, 200, 200),
      // Decl in big
      text("touterA", "a = 1", 10, 10),
      // Decl in small
      text("tinnerA", "a = 99", 60, 60),
      // Formula in small
      text("tf", "=$a", 60, 100),
    ]);
    const out = process(s);
    expect(out.results.get("tf")?.displayText).toBe("99");
  });

  it("AC6: cycle detection — a=$b, b=$a → #CYCLE", () => {
    const s = scene([
      container("R", 0, 0, 200, 200),
      text("ta", "a = $b", 10, 10),
      text("tb", "b = $a", 10, 40),
    ]);
    const out = process(s);
    expect(out.results.get("ta")?.displayText).toContain("#CYCLE");
    expect(out.results.get("tb")?.displayText).toContain("#CYCLE");
  });

  it("operator precedence", () => {
    const s = scene([text("tf", "=2 + 3 * 4", 0, 0)]);
    const out = process(s);
    expect(out.results.get("tf")?.displayText).toBe("14");
  });

  it("division by zero → #DIV0", () => {
    const s = scene([text("tf", "=1 / 0", 0, 0)]);
    const out = process(s);
    expect(out.results.get("tf")?.displayText).toBe("#DIV0");
  });

  it("unknown function → #NAME", () => {
    const s = scene([text("tf", "=foo(1)", 0, 0)]);
    const out = process(s);
    expect(out.results.get("tf")?.displayText).toContain("#NAME");
  });

  it("builtins: sum, min, max, round, abs, if", () => {
    const s = scene([
      text("t1", "=sum(1, 2, 3, 4)", 0, 0),
      text("t2", "=min(5, 2, 8)", 0, 30),
      text("t3", "=max(5, 2, 8)", 0, 60),
      text("t4", "=round(3.456, 1)", 0, 90),
      text("t5", "=abs(-7)", 0, 120),
      text("t6", "=if(1 < 2, 10, 20)", 0, 150),
    ]);
    const out = process(s);
    expect(out.results.get("t1")?.displayText).toBe("10");
    expect(out.results.get("t2")?.displayText).toBe("2");
    expect(out.results.get("t3")?.displayText).toBe("8");
    expect(out.results.get("t4")?.displayText).toBe("3.5");
    expect(out.results.get("t5")?.displayText).toBe("7");
    expect(out.results.get("t6")?.displayText).toBe("10");
  });

  it("declaration display shows computed value", () => {
    const s = scene([
      container("R", 0, 0, 200, 200),
      text("ta", "a = 2 + 3", 10, 10),
    ]);
    const out = process(s);
    expect(out.results.get("ta")?.displayText).toBe("a = 5");
  });

  it("indirect cycle a→b→c→a", () => {
    const s = scene([
      container("R", 0, 0, 200, 200),
      text("ta", "a = $b", 10, 10),
      text("tb", "b = $c", 10, 40),
      text("tc", "c = $a", 10, 70),
    ]);
    const out = process(s);
    expect(out.results.get("ta")?.displayText).toContain("#CYCLE");
    expect(out.results.get("tb")?.displayText).toContain("#CYCLE");
    expect(out.results.get("tc")?.displayText).toContain("#CYCLE");
  });

  it("undef variable produces #REF", () => {
    const s = scene([text("tf", "=$nope", 0, 0)]);
    const out = process(s);
    expect(out.results.get("tf")?.displayText).toContain("#REF");
  });

  it("multi-line text element with decl and formula", () => {
    const s = scene([
      container("R", 0, 0, 200, 200),
      text("multi", "x = 4\ny = 5\n=$x * $y", 10, 10),
    ]);
    const out = process(s);
    const lines = out.results.get("multi")?.displayText.split("\n");
    expect(lines).toEqual(["x = 4", "y = 5", "20"]);
  });

  it("error propagation: consumer of #DIV0 also errors", () => {
    const s = scene([
      container("R", 0, 0, 200, 200),
      text("ta", "a = 1 / 0", 10, 10),
      text("tf", "=$a + 1", 10, 40),
    ]);
    const out = process(s);
    expect(out.results.get("ta")?.displayText).toContain("#DIV0");
    expect(out.results.get("tf")?.displayText).toContain("#DIV0");
  });

  it("plain text passes through unchanged", () => {
    const s = scene([text("t", "this is just a note", 0, 0)]);
    const out = process(s);
    expect(out.results.get("t")?.displayText).toBe("this is just a note");
  });

  it("redeclaration emits warning", () => {
    const s = scene([
      container("R", 0, 0, 200, 200),
      text("t1", "a = 1", 10, 10),
      text("t2", "a = 2", 10, 40),
    ]);
    const out = process(s);
    const warnings = out.diagnostics.filter((d) => d.code === "REDECLARED");
    expect(warnings.length).toBe(1);
  });

  it("global declarations (outside any container) work", () => {
    const s = scene([
      text("ta", "a = 7", 10, 10),
      text("tf", "=$a * 2", 60, 60),
    ]);
    const out = process(s);
    expect(out.results.get("tf")?.displayText).toBe("14");
  });
});
