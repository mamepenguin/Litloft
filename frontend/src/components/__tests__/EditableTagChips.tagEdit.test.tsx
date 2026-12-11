import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { EditableTagChips } from "@/components/EditableTagChips";

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getDriveTags: vi.fn().mockResolvedValue([]),
}));

const REFUSAL = "This note's frontmatter can't be read, so its tags can't be changed here";
const FAILED = "Failed to update tags";

const md = {
  id: "fMd00000001A",
  mime_type: "text/markdown",
  filename: "note.md",
  drive: "notes",
  folder_path: "",
};

type PutAnswer = "ok" | 412 | { gate: Promise<void> };

function deferred() {
  let release!: () => void;
  const gate = new Promise<void>((r) => {
    release = r;
  });
  return { gate, release };
}

/** A fake file server: `/stream` serves the current note, `PUT /content` stores it. */
function stubServer(initial: string) {
  const state = { note: initial, version: 1, inFlight: 0, maxInFlight: 0 };
  const puts: string[] = [];
  const answers: PutAnswer[] = [];
  const fetchSpy = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method === "GET" && url.includes(`/api/files/${md.id}/stream`)) {
      return new Response(state.note, {
        status: 200,
        headers: { etag: `"v${state.version}"` },
      });
    }
    if (method === "PUT" && url.includes(`/api/files/${md.id}/content`)) {
      const body = String(init?.body);
      puts.push(body);
      state.inFlight += 1;
      state.maxInFlight = Math.max(state.maxInFlight, state.inFlight);
      const answer = answers.shift() ?? "ok";
      try {
        if (typeof answer === "object") await answer.gate;
        if (answer === 412) return new Response("", { status: 412 });
        state.note = body;
        state.version += 1;
        return new Response("", { status: 200, headers: { etag: `"v${state.version}"` } });
      } finally {
        state.inFlight -= 1;
      }
    }
    return new Response("unexpected", { status: 500 });
  });
  vi.stubGlobal("fetch", fetchSpy);
  return { state, puts, answers, fetchSpy };
}

function addTag(text: string) {
  fireEvent.click(screen.getByRole("button", { name: /Add tag/ }));
  const input = screen.getByPlaceholderText("Tag name...") as HTMLInputElement;
  fireEvent.change(input, { target: { value: text } });
  fireEvent.keyDown(input, { key: "Enter" });
}

function chips(): string[] {
  return screen
    .queryAllByLabelText(/^Remove /)
    .map((el) => (el.getAttribute("aria-label") ?? "").replace(/^Remove /, ""));
}

const pause = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

beforeEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SPEC-CORE-204 standalone chip save on a .md note", () => {
  it("I1 [SPEC-CORE-204] a chip add keeps frontmatter tags that were never chips and the other keys' text", async () => {
    const server = stubServer(
      "---\ndate: 2024-01-01\ntags:\n  - a\n  - has space\n  - unseen\n---\nbody\n",
    );
    render(<EditableTagChips file={md} initialTags={["a"]} />);
    addTag("b");
    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect(server.puts[0]).toBe(
      "---\ndate: 2024-01-01\ntags:\n  - a\n  - has space\n  - unseen\n  - b\n---\nbody\n",
    );
  });

  it("I6 [SPEC-CORE-204] an add and its removal inside one burst send nothing", async () => {
    const server = stubServer("---\ntags: [a]\n---\nbody\n");
    render(<EditableTagChips file={md} initialTags={["a"]} />);
    addTag("b");
    fireEvent.click(screen.getByLabelText("Remove b"));
    await pause(900);
    expect(server.fetchSpy).not.toHaveBeenCalled();
  });

  it("I6 [SPEC-CORE-204] a failed save puts the chips and the host back to the base", async () => {
    const server = stubServer("---\ntags: [a]\n---\nbody\n");
    server.answers.push(412);
    const onTagsChange = vi.fn();
    render(<EditableTagChips file={md} initialTags={["a"]} onTagsChange={onTagsChange} />);
    addTag("b");
    await waitFor(() => expect(server.puts).toHaveLength(1));
    await waitFor(() => expect(chips()).toEqual(["a"]));
    expect(onTagsChange).toHaveBeenLastCalledWith(["a"]);
    expect(screen.getByText(FAILED)).toBeInTheDocument();

    addTag("c");
    await waitFor(() => expect(server.puts).toHaveLength(2));
    expect(server.puts[1]).toBe("---\ntags: [a, c]\n---\nbody\n");
  });

  it("I6 [SPEC-CORE-204] a burst whose timer fires during a save waits for it, then saves against the new base", async () => {
    const server = stubServer("---\ntags:\n  - a\n---\nbody\n");
    const first = deferred();
    server.answers.push({ gate: first.gate });
    render(<EditableTagChips file={md} initialTags={["a"]} />);

    addTag("b");
    await waitFor(() => expect(server.puts).toHaveLength(1));
    addTag("c");
    await pause(900);
    expect(server.puts).toHaveLength(1);

    await act(async () => first.release());
    await waitFor(() => expect(server.puts).toHaveLength(2));
    expect(server.state.maxInFlight).toBe(1);
    expect(server.puts[1]).toBe("---\ntags:\n  - a\n  - b\n  - c\n---\nbody\n");
  });

  it("I6 [SPEC-CORE-204] a changed initialTags handed in while idle replaces the chips and the base", async () => {
    const server = stubServer("---\ndate: 2024-01-01\ntags:\n  - a\n  - z\n---\nbody\n");
    const { rerender } = render(<EditableTagChips file={md} initialTags={["a"]} />);
    rerender(<EditableTagChips file={md} initialTags={["a", "z"]} />);
    await waitFor(() => expect(chips()).toEqual(["a", "z"]));

    fireEvent.click(screen.getByLabelText("Remove z"));
    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect(server.puts[0]).toBe("---\ndate: 2024-01-01\ntags:\n  - a\n---\nbody\n");
  });

  it("I6 [SPEC-CORE-204] a changed initialTags handed in while a save is pending changes neither chips nor base", async () => {
    const server = stubServer("---\ntags:\n  - a\n---\nbody\n");
    const { rerender } = render(<EditableTagChips file={md} initialTags={["a"]} />);
    addTag("b");
    rerender(<EditableTagChips file={md} initialTags={["q"]} />);
    expect(chips()).toEqual(["a", "b"]);

    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect(server.puts[0]).toBe("---\ntags:\n  - a\n  - b\n---\nbody\n");
    expect(chips()).toEqual(["a", "b"]);
  });

  it("I6 [SPEC-CORE-204] a changed initialTags handed in while a save is in flight is ignored", async () => {
    const server = stubServer("---\ntags:\n  - a\n---\nbody\n");
    const first = deferred();
    server.answers.push({ gate: first.gate });
    const { rerender } = render(<EditableTagChips file={md} initialTags={["a"]} />);
    addTag("b");
    await waitFor(() => expect(server.puts).toHaveLength(1));
    rerender(<EditableTagChips file={md} initialTags={["q"]} />);
    await act(async () => first.release());
    await pause(50);
    expect(chips()).toEqual(["a", "b"]);
  });
});

describe("SPEC-CORE-204 refusal on a note whose frontmatter cannot be read", () => {
  const CRLF = "---\r\ntags: [a]\r\n---\r\nbody\r\n";

  it("I5 [SPEC-CORE-204] standalone: no PUT, the refusal message, chips and host back to the base", async () => {
    const server = stubServer(CRLF);
    const onTagsChange = vi.fn();
    render(<EditableTagChips file={md} initialTags={["a"]} onTagsChange={onTagsChange} />);
    addTag("b");
    await screen.findByText(REFUSAL);
    expect(server.puts).toEqual([]);
    expect(chips()).toEqual(["a"]);
    expect(onTagsChange).toHaveBeenLastCalledWith(["a"]);
  });

  it("I5 [SPEC-CORE-204] the refusal message survives closing the add field and clears on the next chip action", async () => {
    stubServer(CRLF);
    render(<EditableTagChips file={md} initialTags={["a"]} />);
    addTag("b");
    await screen.findByText(REFUSAL);

    fireEvent.click(screen.getByRole("button", { name: /Add tag/ }));
    fireEvent.keyDown(screen.getByPlaceholderText("Tag name..."), { key: "Escape" });
    expect(screen.getByText(REFUSAL)).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Remove a"));
    await waitFor(() => expect(screen.queryByText(REFUSAL)).toBeNull());
  });

  it("I5 [SPEC-CORE-204] a local validation message replaces the refusal message", async () => {
    stubServer(CRLF);
    render(<EditableTagChips file={md} initialTags={["a"]} />);
    addTag("b");
    await screen.findByText(REFUSAL);

    addTag("bad name");
    await screen.findByText(/Contains invalid characters/);
    expect(screen.queryByText(REFUSAL)).toBeNull();
  });

  it("I5 [SPEC-CORE-204] switching to another file clears the refusal message", async () => {
    stubServer(CRLF);
    const { rerender } = render(<EditableTagChips file={md} initialTags={["a"]} />);
    addTag("b");
    await screen.findByText(REFUSAL);

    rerender(<EditableTagChips file={{ ...md, id: "fMd00000002B" }} initialTags={[]} />);
    await waitFor(() => expect(screen.queryByText(REFUSAL)).toBeNull());
  });

  it("I5 [SPEC-CORE-204] content mode: the buffer is not changed, the chips follow the buffer, the message shows", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const onContentChange = vi.fn();
    render(
      <EditableTagChips
        file={md}
        content={"---\ntags: foo\n---\nbody\n"}
        onContentChange={onContentChange}
      />,
    );
    addTag("b");
    await screen.findByText(REFUSAL);
    expect(onContentChange).not.toHaveBeenCalled();
    expect(chips()).not.toContain("b");
  });
});

describe("SPEC-CORE-204 content mode edits the buffer's tags span only", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  function lastContent(spy: ReturnType<typeof vi.fn>): string {
    return spy.mock.calls[spy.mock.calls.length - 1][0];
  }

  it("I3 [SPEC-CORE-204] an add keeps comments, dates and every other byte", async () => {
    const onContentChange = vi.fn();
    render(
      <EditableTagChips
        file={md}
        content={"---\n# c\ndate: 2024-01-01\ntags:\n  - a\n---\nbody\n"}
        onContentChange={onContentChange}
      />,
    );
    addTag("b");
    await waitFor(() => expect(onContentChange).toHaveBeenCalled());
    expect(lastContent(onContentChange)).toBe(
      "---\n# c\ndate: 2024-01-01\ntags:\n  - a\n  - b\n---\nbody\n",
    );
  });

  it("I3 [SPEC-CORE-204] a removal rewrites only the one-line flow list", async () => {
    const onContentChange = vi.fn();
    render(
      <EditableTagChips
        file={md}
        content={"---\ntitle: 'Q'\ntags: [keep, drop]\n---\n\nbody\n"}
        onContentChange={onContentChange}
      />,
    );
    fireEvent.click(screen.getByLabelText("Remove drop"));
    await waitFor(() => expect(onContentChange).toHaveBeenCalled());
    expect(lastContent(onContentChange)).toBe("---\ntitle: 'Q'\ntags: [keep]\n---\n\nbody\n");
  });

  it("I3 [SPEC-CORE-204] a leading BOM is kept", async () => {
    const onContentChange = vi.fn();
    render(
      <EditableTagChips
        file={md}
        content={"﻿---\ntags: [a]\n---\nbody\n"}
        onContentChange={onContentChange}
      />,
    );
    addTag("b");
    await waitFor(() => expect(onContentChange).toHaveBeenCalled());
    expect(lastContent(onContentChange)).toBe("﻿---\ntags: [a, b]\n---\nbody\n");
  });
});
