import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { SelectionBar } from "../SelectionBar";

const api = vi.hoisted(() => ({
  batchDelete: vi.fn(),
  batchGetFiles: vi.fn(),
  batchMove: vi.fn(),
  batchPurge: vi.fn(),
  batchRestore: vi.fn(),
  batchTag: vi.fn(),
}));
vi.mock("@/lib/api", () => api);

const toast = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
}));
vi.mock("../ToastProvider", () => ({ useToast: () => toast }));

vi.mock("../ConfirmDialog", () => ({ ConfirmDialog: () => null }));
vi.mock("../MoveDialog", () => ({ MoveDialog: () => null }));
vi.mock("../CollectionPicker", () => ({ CollectionPicker: () => null }));
vi.mock("../ClipboardProvider", () => ({
  useClipboard: () => ({
    clipboard: null,
    copy: vi.fn(),
    cut: vi.fn(),
    paste: vi.fn(),
    clear: vi.fn(),
    isCut: () => false,
  }),
}));

const idsOf = (n: number) => Array.from({ length: n }, (_, i) => `f${String(i).padStart(4, "0")}`);
const sorted = (xs: string[]) => [...xs].sort();

type Props = Parameters<typeof SelectionBar>[0];

function baseProps(ids: string[], extra: Partial<Props> = {}): Props {
  return {
    count: ids.length,
    selectedIds: new Set(ids),
    totalCount: 500,
    drive: "main",
    currentPath: "",
    onSelectAll: vi.fn(),
    onClear: vi.fn(),
    onComplete: vi.fn(),
    onSelectOnly: vi.fn(),
    ...extra,
  } as Props;
}

/** Each request refuses the ids of its own chunk that are in `refused`. */
function refusing(refused: Set<string>) {
  api.batchTag.mockImplementation(async (ids: string[]) => {
    const errors = ids
      .filter((id) => refused.has(id))
      .map((id) => ({ id, error: "unreadable frontmatter" }));
    return { updated: ids.length - errors.length, errors };
  });
}

function tagWith(text: string) {
  fireEvent.click(screen.getByLabelText("Tagging"));
  fireEvent.change(screen.getByPlaceholderText("tag1, tag2..."), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
}

describe("SPEC-CORE-205 bulk tag reports the files it refused", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("I8 [SPEC-CORE-205] one toast with the count, the selection narrowed to the refused files, the field closed", async () => {
    const ids = idsOf(3);
    refusing(new Set([ids[1]]));
    const props = baseProps(ids);
    render(<SelectionBar {...props} />);
    tagWith("x");

    await waitFor(() => expect(props.onComplete).toHaveBeenCalledTimes(1));
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(String(toast.error.mock.calls[0][0])).toBe("1 files were not tagged");
    expect(props.onSelectOnly).toHaveBeenCalledTimes(1);
    expect(vi.mocked(props.onSelectOnly!).mock.calls[0][0]).toEqual([ids[1]]);
    expect(props.onClear).not.toHaveBeenCalled();
    expect(screen.queryByPlaceholderText("tag1, tag2...")).toBeNull();
  });

  it("I8 [SPEC-CORE-205] in the inbox the refused files are summed over every batch", async () => {
    const ids = idsOf(150);
    const refused = [ids[3], ids[120], ids[149]];
    refusing(new Set(refused));
    const props = baseProps(ids, { isInboxView: true, onInboxDone: vi.fn() });
    render(<SelectionBar {...props} />);
    tagWith("x");

    await waitFor(() => expect(props.onComplete).toHaveBeenCalledTimes(1));
    expect(api.batchTag.mock.calls.length).toBeGreaterThan(1);
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(String(toast.error.mock.calls[0][0])).toBe("3 files were not tagged");
    expect(props.onSelectOnly).toHaveBeenCalledTimes(1);
    expect(sorted(vi.mocked(props.onSelectOnly!).mock.calls[0][0] as string[])).toEqual(
      sorted(refused),
    );
    expect(props.onClear).not.toHaveBeenCalled();
  });
});
