"use client";

import { useContext, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useHighlightPassage } from "@/hooks/useHighlightPassage";
import { useFindMarksIn } from "@/hooks/useFindMarksIn";
import { useFindTextBody } from "@/components/FileDetail/find/FindContext";
import { isTextFindRow } from "@/lib/findMarks";
import { HighlightFileContext } from "@/lib/highlightStore";
import { HighlightControls } from "@/components/HighlightControls";
import { useDocumentCapturePublisher } from "@/hooks/useDocumentCapturePublisher";
import {
  TextScrollFileIdContext,
  useTextScrollProgress,
} from "@/lib/textScrollProgress";
import type { DocumentCaptureController } from "@/lib/documentCapture";
import MarkdownIt from "markdown-it";
import type Token from "markdown-it/lib/token.mjs";
// @ts-expect-error -- no bundled type definitions
import taskLists from "markdown-it-task-lists";
import hljs from "highlight.js";
import DOMPurify from "isomorphic-dompurify";
import matter from "gray-matter";
import { type WikiResolveResult } from "@/lib/api";
import { PropertiesPanel } from "@/components/PropertiesPanel";
import {
  readLoftImageSize,
  requestLoftImageSizes,
  type LoftImageSize,
} from "@/lib/loftImageSizes";

export type { WikiResolveResult };

// Initialize only once so that calling mermaid.initialize() on subsequent
// re-renders doesn't reset internal state.
let mermaidRenderCount = 0;
const MERMAID_SVG_LIMIT = 32;
const mermaidSvgCache = new Map<string, string>();
const getMermaid = (() => {
  let promise: Promise<typeof import("mermaid")["default"]> | null = null;
  return () => {
    if (!promise) {
      promise = import("mermaid").then(({ default: m }) => {
        m.initialize({ startOnLoad: false, theme: "neutral", securityLevel: "loose" });
        return m;
      });
    }
    return promise;
  };
})();

function rememberMermaidSvg(source: string, svg: string) {
  mermaidSvgCache.delete(source);
  mermaidSvgCache.set(source, svg);
  if (mermaidSvgCache.size > MERMAID_SVG_LIMIT) {
    const oldest = mermaidSvgCache.keys().next().value;
    if (oldest !== undefined) mermaidSvgCache.delete(oldest);
  }
}

function takeMermaidSvg(source: string): string | undefined {
  const svg = mermaidSvgCache.get(source);
  if (svg === undefined) return undefined;
  mermaidSvgCache.delete(source);
  mermaidSvgCache.set(source, svg);
  return svg;
}

function replaceWithDiagram(el: Element, svg: string) {
  const wrapper = document.createElement("div");
  wrapper.className = "mermaid-diagram";
  wrapper.innerHTML = svg;
  el.replaceWith(wrapper);
}

/**
 * data-wiki-target carries the *raw* target so consumers can identify the
 * link regardless of how the user customised its display text.
 */
function renderWikiLinkHtml({
  md,
  target,
  displayText,
  resolution,
}: {
  md: MarkdownIt;
  target: string;
  displayText: string;
  resolution: WikiResolveResult | undefined;
}): string {
  const safeDisplay = md.utils.escapeHtml(displayText);
  const safeTarget = md.utils.escapeHtml(target);
  if (resolution && resolution.kind === "resolved") {
    const safeId = md.utils.escapeHtml(resolution.file_id);
    return (
      `<a class="wiki-link wiki-resolved" ` +
      `href="/files/${safeId}" ` +
      `data-wiki-target="${safeTarget}">` +
      `${safeDisplay}</a>`
    );
  }
  if (resolution && resolution.kind === "ambiguous") {
    const count = resolution.candidates?.length ?? 0;
    const safeTitle = md.utils.escapeHtml(
      `ambiguous link: ${count} matches`,
    );
    return (
      `<span class="wiki-link wiki-ambiguous" ` +
      `data-wiki-target="${safeTarget}" ` +
      `title="${safeTitle}">${safeDisplay}</span>`
    );
  }
  return (
    `<span class="wiki-link wiki-unresolved" ` +
    `data-wiki-target="${safeTarget}">${safeDisplay}</span>`
  );
}

function sourceLinesAttribute(token: Token): string {
  const lines = token.attrGet("data-source-lines");
  return lines ? ` data-source-lines="${lines}"` : "";
}

function createMarkdownRenderer({ withMermaid }: { withMermaid: boolean }): MarkdownIt {
  const md = new MarkdownIt({
    html: false,
    linkify: true,
    typographer: false,
    breaks: false,
  });

  md.use(taskLists, { enabled: true, label: true });

  // Registered ``before("link", ...)`` so the bracketed pair is consumed
  // before linkify gets a chance to auto-link the inner text (a payload
  // like ``[[example.com]]`` would otherwise become a clickable external
  // link).
  md.inline.ruler.before("link", "wiki_link", (state, silent) => {
    const src = state.src;
    const start = state.pos;
    if (src.charCodeAt(start) !== 0x5b /* [ */) return false;
    if (src.charCodeAt(start + 1) !== 0x5b /* [ */) return false;

    const max = state.posMax;
    let end = -1;
    for (let i = start + 2; i < max - 1; i++) {
      const ch = src.charCodeAt(i);
      // Wiki-links don't span lines, matching Obsidian / Foam behaviour.
      if (ch === 0x0a) return false;
      if (ch === 0x5d && src.charCodeAt(i + 1) === 0x5d) {
        end = i;
        break;
      }
    }
    if (end < 0) return false;

    const inner = src.slice(start + 2, end);
    if (inner.length === 0) return false;
    // Nested brackets: bail so markdown-it's standard link pass can deal
    // with it.
    if (inner.indexOf("[") >= 0) return false;

    let target = inner;
    let display: string | null = null;
    const pipeIdx = inner.indexOf("|");
    if (pipeIdx >= 0) {
      target = inner.slice(0, pipeIdx);
      display = inner.slice(pipeIdx + 1);
    }
    const hashIdx = target.indexOf("#");
    let headingSuffix = "";
    if (hashIdx >= 0) {
      headingSuffix = target.slice(hashIdx);
      target = target.slice(0, hashIdx);
    }
    target = target.trim();
    if (target.length === 0) return false;

    if (!silent) {
      const env = state.env as
        | { wikiResolution?: Record<string, WikiResolveResult> }
        | undefined;
      const resolution: WikiResolveResult | undefined =
        env?.wikiResolution?.[target];

      const isIdForm = /^\d{12,17}$/.test(target);
      const resolvedBasename =
        resolution && resolution.kind === "resolved"
          ? resolution.basename
          : undefined;
      const displayText =
        display !== null
          ? display
          : headingSuffix
            ? `${target}${headingSuffix}`
            : isIdForm && resolvedBasename
              ? resolvedBasename
              : target;

      const token = state.push("html_inline", "", 0);
      token.content = renderWikiLinkHtml({
        md,
        target,
        displayText,
        resolution,
      });
    }

    state.pos = end + 2;
    return true;
  });

  const defaultLinkRender: NonNullable<typeof md.renderer.rules.link_open> =
    md.renderer.rules.link_open ??
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
  md.renderer.rules.link_open = function (tokens, idx, options, env, self) {
    const token = tokens[idx];
    const href = token.attrGet("href") ?? "";
    const lower = href.trim().toLowerCase();

    // file_ids are globally unique so no drive context is needed.
    // Validate file_id matches the backend 12-char pattern to prevent
    // path traversal (e.g. loft://../../admin becoming /files/../../admin).
    if (lower.startsWith("loft://")) {
      const rest = href.slice("loft://".length);
      const qIdx = rest.indexOf("?");
      const fileId = qIdx >= 0 ? rest.slice(0, qIdx) : rest;
      if (!/^[A-Za-z0-9_-]{12}$/.test(fileId)) {
        token.attrSet("href", "#");
        return defaultLinkRender(tokens, idx, options, env, self);
      }
      const rawQs = qIdx >= 0 ? rest.slice(qIdx) : "";
      const safeQs = rawQs.replace(/[^?&=A-Za-z0-9_.\-]/g, "");
      const resolved = `/files/${fileId}${safeQs}`;
      token.attrSet("href", resolved);
      token.attrSet("target", "_self");
      token.attrSet("rel", "");
      return defaultLinkRender(tokens, idx, options, env, self);
    }

    if (lower.startsWith("javascript:") || lower.startsWith("data:")) {
      token.attrSet("href", "#");
    }
    token.attrSet("target", "_blank");
    token.attrSet("rel", "noopener noreferrer");
    return defaultLinkRender(tokens, idx, options, env, self);
  };

  md.renderer.rules.image = function (tokens, idx, options, env, self) {
    const token = tokens[idx];
    const src = token.attrGet("src") ?? "";
    const lower = src.trim().toLowerCase();

    if (lower.startsWith("loft://")) {
      const rest = src.slice("loft://".length);
      const qIdx = rest.indexOf("?");
      const fileId = qIdx >= 0 ? rest.slice(0, qIdx) : rest;
      const alt = md.utils.escapeHtml(
        self.renderInlineAsText(token.children ?? [], options, env),
      );
      if (!/^[A-Za-z0-9_-]{12}$/.test(fileId)) {
        return `<span class="loft-image-invalid">${alt}</span>`;
      }
      const envWithIds = env as { loftImageIds?: string[] } | undefined;
      envWithIds?.loftImageIds?.push(fileId);
      const safeId = md.utils.escapeHtml(fileId);
      const size = readLoftImageSize(fileId);
      const sizeAttrs = size
        ? ` width="${size.width}" height="${size.height}" class="bg-bg-elevated"`
        : "";
      return (
        `<a href="/files/${safeId}" class="loft-image-link">` +
        `<img src="/api/files/${safeId}/stream" alt="${alt}"${sizeAttrs} loading="lazy" />` +
        `</a>`
      );
    }

    const altIdx = token.attrIndex("alt");
    if (altIdx >= 0 && token.attrs) {
      token.attrs[altIdx][1] = self.renderInlineAsText(
        token.children ?? [],
        options,
        env,
      );
    }
    return self.renderToken(tokens, idx, options);
  };

  md.renderer.rules.table_open = (tokens, idx, options, _env, self) =>
    `<div class="markdown-table-scroll">${self.renderToken(tokens, idx, options)}`;
  md.renderer.rules.table_close = (tokens, idx, options, _env, self) =>
    `${self.renderToken(tokens, idx, options)}</div>\n`;

  // Mermaid blocks are only emitted as hydratable placeholders when the caller
  // opts in. Untrusted sources (e.g. LLM answers) run with withMermaid=false so
  // mermaid's securityLevel:"loose" click directives can't bypass DOMPurify via
  // post-sanitize SVG injection.
  md.renderer.rules.fence = (tokens, idx) => {
    const token = tokens[idx];
    const lang = token.info.trim().split(/\s+/)[0] ?? "";
    const lines = sourceLinesAttribute(token);

    if (withMermaid && lang === "mermaid") {
      const escaped = md.utils.escapeHtml(token.content);
      return `<pre class="mermaid-source"${lines}>${escaped}</pre>\n`;
    }

    if (lang && hljs.getLanguage(lang)) {
      const highlighted = hljs.highlight(token.content, {
        language: lang,
        ignoreIllegals: true,
      }).value;
      return `<pre class="code-block"${lines}><code class="hljs language-${lang}">${highlighted}</code></pre>\n`;
    }

    const escaped = md.utils.escapeHtml(token.content);
    return `<pre class="code-block"${lines}><code class="hljs">${escaped}</code></pre>\n`;
  };

  // The find mark follows a text row's source line, so each block carries the
  // lines it came from. gray-matter has already removed the frontmatter, so
  // the offset in `env` restores full-source line numbers.
  md.core.ruler.push("source_lines", (state) => {
    const offset = Number(
      (state.env as { sourceLineOffset?: number }).sourceLineOffset ?? 0,
    );
    for (const token of state.tokens) {
      if (!token.map || token.nesting === -1 || token.type === "inline") continue;
      token.attrSet(
        "data-source-lines",
        `${token.map[0] + offset}-${token.map[1] + offset}`,
      );
    }
  });

  // A core rule (not an inline rule) because grouping needs lookahead.
  // Whitespace-only separators are dropped from the group rather than
  // kept — the CSS `gap` supplies spacing, so a leftover whitespace node
  // would unevenly widen that one gap.
  md.core.ruler.push("image_group", (state) => {
    const isImage = (t: Token) => t.type === "image";
    const isWhitespaceSep = (t: Token) =>
      t.type === "softbreak" ||
      t.type === "hardbreak" ||
      (t.type === "text" && t.content.trim() === "");

    for (const blockToken of state.tokens) {
      const children = blockToken.children;
      if (!children || children.length === 0) continue;

      const result: Token[] = [];
      let i = 0;
      while (i < children.length) {
        if (!isImage(children[i])) {
          result.push(children[i]);
          i++;
          continue;
        }

        let j = i;
        let lastImage = i;
        while (
          j < children.length &&
          (isImage(children[j]) || isWhitespaceSep(children[j]))
        ) {
          if (isImage(children[j])) lastImage = j;
          j++;
        }
        const run = children.slice(i, lastImage + 1);
        const imageCount = run.filter(isImage).length;

        if (imageCount < 2) {
          result.push(children[i]);
          i++;
          continue;
        }

        const open = new state.Token("html_inline", "", 0);
        open.content = '<span class="markdown-image-group">';
        const close = new state.Token("html_inline", "", 0);
        close.content = "</span>";

        result.push(open);
        for (const t of run) {
          if (isImage(t)) result.push(t);
        }
        result.push(close);

        i = lastImage + 1;
      }

      blockToken.children = result;
    }
  });

  return md;
}

const mdWithMermaid = createMarkdownRenderer({ withMermaid: true });
const mdPlain = createMarkdownRenderer({ withMermaid: false });

function renderMarkdownToSafeHtml(
  source: string,
  withMermaid: boolean,
  _drive?: string,
  wikiResolution?: Record<string, WikiResolveResult>,
): {
  frontmatter: Record<string, unknown>;
  html: string;
  frontmatterLines: number;
  loftImageIds: string[];
} {
  const parsed = matter(source);
  const removed = source.slice(0, source.length - parsed.content.length);
  let frontmatterLines = 0;
  for (const character of removed) {
    if (character === "\n") frontmatterLines += 1;
  }
  const md = withMermaid ? mdWithMermaid : mdPlain;
  // On the env object rather than a module-level singleton, which would
  // race on concurrent renders.
  const loftImageIds: string[] = [];
  const env: {
    wikiResolution?: Record<string, WikiResolveResult>;
    sourceLineOffset?: number;
    loftImageIds?: string[];
  } = { sourceLineOffset: frontmatterLines, loftImageIds };
  if (wikiResolution) env.wikiResolution = wikiResolution;
  const rawHtml = md.render(parsed.content, env);
  const safeHtml = DOMPurify.sanitize(rawHtml, {
    FORBID_TAGS: ["script", "iframe", "object", "embed", "form"],
    FORBID_ATTR: ["onload", "onerror", "onclick", "onmouseover"],
    // Allow target on <a> because our renderer forces rel="noopener noreferrer"
    // alongside it, so there is no tabnabbing risk.
    ADD_ATTR: ["target", "checked", "disabled", "data-wiki-target", "loading"],
  });
  return {
    frontmatter: parsed.data as Record<string, unknown>,
    html: safeHtml,
    frontmatterLines,
    loftImageIds,
  };
}

export function loftImageIdsInMarkdown(source: string): string[] {
  const parsed = matter(source);
  const tokens = mdPlain.parse(parsed.content, {});
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const token of tokens) {
    if (!token.children) continue;
    for (const child of token.children) {
      if (child.type !== "image") continue;
      const src = (child.attrGet("src") ?? "").trim();
      if (!src.toLowerCase().startsWith("loft://")) continue;
      const rest = src.slice("loft://".length);
      const qIdx = rest.indexOf("?");
      const fileId = qIdx >= 0 ? rest.slice(0, qIdx) : rest;
      if (!/^[A-Za-z0-9_-]{12}$/.test(fileId) || seen.has(fileId)) continue;
      seen.add(fileId);
      ids.push(fileId);
    }
  }
  return ids;
}

function applyLoftImageSize(
  container: HTMLElement,
  id: string,
  size: LoftImageSize,
): void {
  const images = container.querySelectorAll<HTMLImageElement>(
    `img[src="/api/files/${id}/stream"]`,
  );
  for (const img of images) {
    img.setAttribute("width", String(size.width));
    img.setAttribute("height", String(size.height));
    img.classList.add("bg-bg-elevated");
  }
}

/**
 * `mermaid`: disable for untrusted content — mermaid's securityLevel:"loose"
 * click directives can bypass DOMPurify since mermaid injects SVG via
 * innerHTML after the sanitizer runs.
 */
export function MarkdownPreview({
  source,
  showFrontmatter = true,
  chrome = true,
  mermaid = true,
  className,
  drive,
  editable,
  onTagsChange,
  onTagsSaved,
  onSourceChange,
  highlight,
  wikiResolution,
  onDocumentCaptureController,
}: {
  source: string;
  showFrontmatter?: boolean;
  chrome?: boolean;
  mermaid?: boolean;
  className?: string;
  /**
   * Each key is the raw target text of a ``[[X]]`` (without ``|display`` /
   * ``#heading`` suffix).
   */
  wikiResolution?: Record<string, WikiResolveResult>;
  onDocumentCaptureController?: (
    controller: DocumentCaptureController | null,
  ) => void;
  drive?: string;
  /**
   * The caller must refetch ``source`` after a successful save to see the
   * new frontmatter, unless ``onSourceChange`` is also provided.
   */
  editable?: {
    id: string;
    mime_type: string;
    filename: string;
    drive: string;
    folder_path: string;
  };
  onTagsChange?: (tags: string[]) => void;
  onTagsSaved?: (tags: string[]) => void;
  /**
   * When provided together with ``editable``, chip edits rewrite
   * ``source`` and flow the new string back through this callback instead
   * of saving, so there is no second writer racing the parent's own
   * auto-save.
   */
  onSourceChange?: (nextSource: string) => void;
  highlight?: string;
}) {
  const { frontmatter, html, frontmatterLines, loftImageIds } = useMemo(
    () => renderMarkdownToSafeHtml(source, mermaid, drive, wikiResolution),
    [source, mermaid, drive, wikiResolution],
  );

  const containerRef = useRef<HTMLDivElement>(null);
  const requestedLoftIdsRef = useRef<Set<string>>(new Set());
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const missing: string[] = [];
    for (const id of loftImageIds) {
      const size = readLoftImageSize(id);
      if (size) {
        applyLoftImageSize(container, id, size);
        continue;
      }
      if (size === null) continue;
      if (requestedLoftIdsRef.current.has(id)) continue;
      requestedLoftIdsRef.current.add(id);
      missing.push(id);
    }
    if (missing.length === 0) return;
    void requestLoftImageSizes(missing, (id, size) => {
      if (!size) return;
      const current = containerRef.current;
      if (current) applyLoftImageSize(current, id, size);
    });
  }, [loftImageIds]);
  const highlightFileId = useContext(HighlightFileContext);
  useTextScrollProgress({
    fileId: useContext(TextScrollFileIdContext),
    targetRef: containerRef,
    hasExplicitTarget: Boolean(highlight),
  });
  // React compares this object, not its string: a fresh one on each render
  // resets the body's innerHTML, dropping the citation and find marks.
  const bodyHtml = useMemo(() => ({ __html: html }), [html]);
  useDocumentCapturePublisher(
    containerRef,
    onDocumentCaptureController,
    { includeHeading: true },
  );
  useHighlightPassage(containerRef, highlight, html.length > 0);
  const ownsText = useFindTextBody();
  useFindMarksIn(
    () => containerRef.current,
    (row) => ownsText && isTextFindRow(row),
    true,
    { text: source, bodyStartLine: frontmatterLines, mode: "markdown" },
  );

  useLayoutEffect(() => {
    if (!mermaid) return;
    const container = containerRef.current;
    if (!container) return;

    for (const el of container.querySelectorAll<HTMLPreElement>(
      "pre.mermaid-source",
    )) {
      const svg = takeMermaidSvg(el.textContent ?? "");
      if (svg === undefined) continue;
      replaceWithDiagram(el, svg);
    }
  });

  // Deliberately does NOT depend on [html]: React may re-apply
  // dangerouslySetInnerHTML when the parent re-renders, wiping out
  // previously-rendered SVG and restoring the placeholders.
  useEffect(() => {
    if (!mermaid) return;
    const container = containerRef.current;
    if (!container) return;

    const pendingEls = Array.from(
      container.querySelectorAll<HTMLPreElement>("pre.mermaid-source"),
    );
    if (pendingEls.length === 0) return;

    let active = true;

    getMermaid()
      .then(async (mermaid) => {
        for (const el of pendingEls) {
          if (!active || !el.isConnected) continue;

          const src = el.textContent ?? "";
          const id = `mermaid-${++mermaidRenderCount}`;
          try {
            const { svg } = await mermaid.render(id, src);
            rememberMermaidSvg(src, svg);
            if (!active || !el.isConnected) continue;
            replaceWithDiagram(el, svg);
          } catch (err) {
            if (!active || !el.isConnected) continue;
            const errEl = document.createElement("div");
            errEl.className = "mermaid-error";
            errEl.textContent = `Diagram error: ${err instanceof Error ? err.message : String(err)}`;
            el.replaceWith(errEl);
          }
        }
      })
      .catch(() => {
        if (!active) return;
        for (const el of pendingEls) {
          if (el.isConnected) el.classList.remove("mermaid-source");
        }
      });

    return () => {
      active = false;
    };
  });

  // No nested scroll container here: it breaks citation jump, because the
  // highlight target lands inside an off-screen scroll viewport that the
  // page-level scroll cannot reach.
  const bodyClass = `markdown-body ${
    chrome
      ? `reading-measure mx-auto px-6 py-6 text-base leading-relaxed text-text-primary${className ? ` ${className}` : ""}`
      : className ?? ""
  }`.trim();

  const body = (
    <div
      ref={containerRef}
      className={bodyClass}
      dangerouslySetInnerHTML={bodyHtml}
    />
  );

  const controls = (
    <HighlightControls
      getContainer={() => containerRef.current}
      fileId={highlightFileId}
      renderKey={html}
    />
  );

  if (!chrome) {
    return (
      <>
        {body}
        {controls}
      </>
    );
  }

  return (
    <div className="w-full overflow-hidden rounded-xl bg-bg-card">
      {showFrontmatter && (
        <div className="reading-measure mx-auto px-6 pt-6">
          <PropertiesPanel
            frontmatter={frontmatter}
            editable={editable}
            onTagsChange={onTagsChange}
            onTagsSaved={onTagsSaved}
            source={onSourceChange ? source : undefined}
            onSourceChange={onSourceChange}
          />
        </div>
      )}
      {body}
      {controls}
    </div>
  );
}

export { MarkdownFileViewer } from "@/components/MarkdownFileViewer";
