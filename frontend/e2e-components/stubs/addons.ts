import type { SlotModule } from "../../src/lib/addons";

import FileAIActionsButton from "../../src/addons/intelligence/FileAIActionsButton";
import ScenesSection from "../../src/addons/intelligence/ScenesSection";

import { DocumentPlainSlot, DocumentSummarySlot } from "./documentSideSlot";
import { PreviewActionSlot } from "./previewActionSlot";
import { TranscriptSlot } from "./transcriptSlot";
import { FileActionsMenuSlot } from "./fileActionsMenuSlot";

export * from "../../src/lib/addons";

/**
 * The fixture inlines its modules, so there is no network to wait on. A
 * non-zero delay is what keeps one in flight, the way a chunk fetch would.
 */
const MODULE_DELAY_MS = Number(
  new URLSearchParams(location.search).get("module-delay") ?? 0,
);

function module(): SlotModule {
  return {
    slotComponents: {
      transcript: TranscriptSlot,
      outline: TranscriptSlot,
      "fixture-scenes": TranscriptSlot,
      "fixture-detailed-summary": TranscriptSlot,
      "fixture-note": TranscriptSlot,
      scenes: ScenesSection,
      "fixture-action": PreviewActionSlot,
      "fixture-doc-summary": DocumentSummarySlot,
      "fixture-doc-plain": DocumentPlainSlot,
      "fixture-actions-menu": FileActionsMenuSlot,
      "fixture-ai-actions": FileAIActionsButton,
    },
  } as unknown as SlotModule;
}

/**
 * The addon modules are not in the fixture; the transcript stands in for one,
 * and the Scenes section is the real one.
 */
export function loadAddonSlotModule(addonName: string): Promise<SlotModule> {
  if (addonName !== "intelligence") {
    return Promise.reject(new Error(`No fixture slot module for ${addonName}`));
  }
  if (MODULE_DELAY_MS > 0) {
    return new Promise((resolve) =>
      setTimeout(() => resolve(module()), MODULE_DELAY_MS),
    );
  }
  return Promise.resolve(module());
}

export function getCachedSlotModule(): SlotModule | undefined {
  return undefined;
}
