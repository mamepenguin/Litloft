/**
 * SPEC-CORE-212: a mermaid diagram already rendered in the tab is drawn from
 * memory before the paint that follows any application of the document's HTML.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, waitFor } from "@testing-library/react";

const mermaidCalls = vi.hoisted(() => ({ renders: [] as string[] }));

vi.mock("mermaid", () => {
  const api = {
    initialize: vi.fn(),
    parse: vi.fn(async () => true),
    run: vi.fn(async () => undefined),
    render: vi.fn(async (id: string, text: string) => {
      mermaidCalls.renders.push(text);
      return {
        svg: `<svg xmlns="http://www.w3.org/2000/svg" id="${id}" data-diagram="${encodeURIComponent(text)}"><g><text>diagram</text></g></svg>`,
      };
    }),
  };
  return { default: api, ...api };
});

import { MarkdownPreview } from "../MarkdownPreview";

const fence = (body: string) => "```mermaid\n" + body + "\n```";
const note = (body: string, around = "Intro paragraph.") => `${around}\n\n${fence(body)}\n\nOutro.`;

const diagramsIn = (root: ParentNode) =>
  [...root.querySelectorAll("svg[data-diagram]")].map((svg) => decodeURIComponent(svg.getAttribute("data-diagram")!).trim());

async function renderedOnce(source: string) {
  const view = render(<MarkdownPreview source={source} />);
  await waitFor(() => expect(diagramsIn(view.container).length).toBeGreaterThan(0));
  view.unmount();
}

let counter = 0;
const unique = () => {
  counter += 1;
  return `flowchart LR\n  A${counter}-->B${counter}`;
};

beforeEach(() => {
  mermaidCalls.renders.length = 0;
});

afterEach(() => {
  cleanup();
});

describe("SPEC-CORE-212 rendered diagrams are kept", () => {
  it("SPEC-CORE-212 I9 a note opened again draws its diagram before the first paint", async () => {
    const body = unique();
    await renderedOnce(note(body));

    const { container } = render(<MarkdownPreview source={note(body)} />);

    expect(diagramsIn(container)).toEqual([body]);
  });

  it("SPEC-CORE-212 I9 editing the text around a diagram re-applies the HTML with the diagram already drawn", async () => {
    const body = unique();
    const view = render(<MarkdownPreview source={note(body, "First words.")} />);
    await waitFor(() => expect(diagramsIn(view.container)).toEqual([body]));

    view.rerender(<MarkdownPreview source={note(body, "First words, and more.")} />);

    expect(view.container.textContent).toContain("and more");
    expect(diagramsIn(view.container)).toEqual([body]);
  });

  it("SPEC-CORE-212 I9 a fence whose source is in memory is drawn from memory in a different note too", async () => {
    const body = unique();
    await renderedOnce(note(body, "Note one."));

    const { container } = render(<MarkdownPreview source={note(body, "A different note entirely.")} />);

    expect(diagramsIn(container)).toEqual([body]);
  });

  it("SPEC-CORE-212 I9 holds 32 diagrams and drops the least recently used", async () => {
    const bodies = Array.from({ length: 32 }, unique);
    for (const body of bodies) await renderedOnce(note(body));
    await renderedOnce(note(bodies[0]));
    const extra = unique();
    await renderedOnce(note(extra));

    const kept = render(<MarkdownPreview source={note(bodies[0])} />);
    expect(diagramsIn(kept.container)).toEqual([bodies[0]]);
    kept.unmount();

    const newest = render(<MarkdownPreview source={note(extra)} />);
    expect(diagramsIn(newest.container)).toEqual([extra]);
    newest.unmount();

    const dropped = render(<MarkdownPreview source={note(bodies[1])} />);
    expect(diagramsIn(dropped.container)).toEqual([]);
    await act(async () => {});
  });
});
