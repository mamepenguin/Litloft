"use client";

import type { ReactNode } from "react";
import { BookOpen } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { AppHeader } from "@/components/appshell/AppHeader";
import { isReadingTargetUsable, READING_BASE_KINDS } from "@/lib/readingAppTarget";
import type { SmartFolder } from "@/types/smartFolder";
import type { ReadingAppState } from "./useReadingApp";

function isUsableTarget(folder: SmartFolder): boolean {
  return isReadingTargetUsable(folder);
}

export function ReadingAppHeader({
  drive,
  state,
  count,
  title,
  breadcrumb,
  actions,
  tabs,
  homeEntry,
}: {
  drive: string;
  state: ReadingAppState;
  /** The count to draw; defaults to the app's own count. */
  count?: number | null;
  title?: string;
  breadcrumb?: ReactNode;
  /** Below the tabs on a phone, beside the Target at `sm` and wider. */
  actions?: ReactNode;
  tabs?: ReactNode;
  /** The key of this app's Home entry. */
  homeEntry?: string;
}) {
  const t = useTranslations("readingApp");
  const locale = useLocale();
  const shownCount = count === undefined ? state.count : count;

  const countDetail =
    shownCount === null
      ? null
      : t("bookCount", {
          count: shownCount,
          formatted: new Intl.NumberFormat(locale).format(shownCount),
        });

  return (
    <AppHeader
      drive={drive}
      icon={BookOpen}
      title={title ?? t("title")}
      countDetail={countDetail}
      breadcrumb={breadcrumb}
      actions={actions}
      tabs={tabs}
      target={{
        drive,
        app: "reading",
        homeEntry: state.targetKnown ? homeEntry : undefined,
        name: state.targetKnown ? (state.targetName ?? t("allBooks")) : null,
        folders: state.smartFolders,
        collections: { list: state.collections, retry: state.retryCollections },
        selectedId: state.targetId,
        currentCount: shownCount,
        label: t("target"),
        defaultLabel: t("allBooks"),
        unavailableLabel: t("targetUnavailable"),
        defaultTargetTypes: READING_BASE_KINDS,
        isUsable: isUsableTarget,
        onChoose: state.chooseTarget,
        onRetryFolders: state.retrySmartFolders,
      }}
    />
  );
}
