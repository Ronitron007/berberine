import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { bracketMatching, HighlightStyle, indentOnInput, indentUnit, LanguageDescription, syntaxHighlighting } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { Annotation, Compartment, EditorState, type Extension, Transaction } from "@codemirror/state";
import { Decoration, EditorView, keymap, lineNumbers } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { type RefObject, useEffect, useId, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";

import { clsx } from "clsx";

import { changesTo } from "./code-editor-changes.ts";

// berberine `kit_components.content`: one closed CodeEditor on the packages of CodeMirror 6. The props are ours
// (`ui_sdk.surface`), and it takes no extension: a CodeMirror package of the widget kit has its own copy of
// `@codemirror/state`, and an editor refuses a part of another copy.

export interface CodeEditorProps {
  /** The accessible name, such as "Source of plan.md". It does not show. */
  label: string;
  /**
   * The text. Keep it in page state and set it at once: a later answer of the host loses letters. A new text, such as from
   * an agent, keeps the cursor, the scroll, and the undo of the person. For another file, give the CodeEditor another
   * `key`, such as the path, so that it starts at the top with no undo. The line ends "\n" and "\r\n" stay as they are. A text
   * that mixes them gets one kind for all lines, at the first change of a person.
   */
  value: string;
  /** Runs at each change of a person, with the whole text. A new `value` does not run it. Without it, nobody can change the text. */
  onValueChange?: (value: string) => void;
  /**
   * The language for the colours: a file name, such as "src/app.tsx", or a short name, such as "python" or "json". The
   * colours load after the text. A language that it does not know has no colours.
   */
  language?: string | undefined;
  /** Keeps the text as it is, such as while the host saves it. A person can still select and copy it. */
  readOnly?: boolean;
  /** Wraps a long line. Without it, the editor scrolls to the side. */
  wrap?: boolean;
  /**
   * The line to show, from 1. The editor marks it, and scrolls to it when the number changes, or when the text gets that
   * line. To show the same line again, set undefined first.
   */
  line?: number | undefined;
  /** Takes away the border and the corners, for an editor that fills a Page or a SplitView with `flush`. */
  flush?: boolean;
  /**
   * Layout classes of the outer element. It fills the height of its parent, so put it in a Page with `flush`, or give it a
   * height, such as `h-60`. In a parent with no height it shows each line.
   *
   * Tab indents the line. A person leaves the editor with Escape and then Tab, so use Escape for nothing else around it.
   * In a text that nobody can change, Tab goes to the next control.
   */
  className?: string;
}

/** The colours of the skin. Each one is a text colour, so it has enough contrast on a field in each skin. */
const COLOURS = HighlightStyle.define([
  { tag: [tags.comment, tags.meta], color: "var(--muted-foreground)" },
  { tag: [tags.keyword, tags.tagName, tags.heading, tags.labelName], color: "var(--warning)" },
  { tag: [tags.string, tags.regexp, tags.inserted, tags.monospace], color: "var(--success)" },
  { tag: [tags.number, tags.bool, tags.null, tags.atom, tags.escape, tags.deleted], color: "var(--destructive-text)" },
  { tag: [tags.definition(tags.variableName), tags.function(tags.definition(tags.variableName)), tags.definition(tags.typeName), tags.className, tags.heading, tags.strong], fontWeight: "600" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: [tags.link, tags.url], textDecoration: "underline" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
]);

const LOOK = EditorView.theme({
  "&": { color: "var(--foreground)", fontSize: "12px", borderRadius: "inherit", flex: "1 1 auto", minHeight: "0", padding: "2px" },
  ".cm-scroller": { fontFamily: "var(--ds-font-family-code)", lineHeight: "18px", borderRadius: "inherit" },
  ".cm-content": { caretColor: "var(--foreground)", padding: "6px 0" },
  ".cm-line": { padding: "0 10px 0 8px" },
  ".cm-gutters": { color: "var(--muted-foreground)", backgroundColor: "var(--well)", border: "none" },
  ".cm-lineNumbers .cm-gutterElement": { padding: "0 4px 0 8px", minWidth: "28px" },
  ".cm-content ::selection, .cm-line::selection": { color: "var(--primary-foreground)", backgroundColor: "var(--primary)" },
  "&.cm-focused .cm-matchingBracket, &.cm-focused .cm-nonmatchingBracket": { backgroundColor: "transparent", boxShadow: "0 0 0 1px var(--input)" },
  ".cm-shown-line": { backgroundColor: "var(--warning-fill)", boxShadow: "inset 2px 0 0 var(--primary-border)" },
});

/** The focus mark of the parts (`design.depth`). The border is outside the editor, so the mark starts 1 px earlier. */
const focusMark = (offset: string) => EditorView.theme({ "&.cm-focused": { outline: "2px solid var(--bb-focus)", outlineOffset: offset } });
const MARK = focusMark("4px");
/** Nothing shows outside an editor that fills its box, so the mark is inside. */
const FLUSH_MARK = focusMark("-2px");

/** A change of the text that comes from `value`, and not from a person. */
const FROM_PARENT = Annotation.define<true>();

const FIXED: Extension = [
  lineNumbers(),
  history(),
  bracketMatching(),
  indentOnInput(),
  // A Tab gives the indent that the text has already.
  indentUnit.compute(["doc"], (state) => /^(?: {2}| {4}|\t)(?=\S)/mu.exec(state.sliceDoc(0, 5000))?.[0] ?? "  "),
  keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
  syntaxHighlighting(COLOURS),
  LOOK,
];

const shownLine = Decoration.line({ class: "cm-shown-line", attributes: { "data-brne": "code-editor-line" } });
const hasLine = (state: EditorState, line: number | undefined): line is number => line !== undefined && Number.isInteger(line) && line >= 1 && line <= state.doc.lines;
const markLine = (line: number | undefined) => EditorView.decorations.compute(["doc"], (state) => hasLine(state, line) ? Decoration.set(shownLine.range(state.doc.line(line).from)) : Decoration.none);

const NO_COLOURS: Extension = [];

function languageOf(name: string): LanguageDescription | null {
  const file = name.slice(name.lastIndexOf("/") + 1);
  return LanguageDescription.matchFilename(languages, file)
    ?? LanguageDescription.matchLanguageName(languages, name, false)
    ?? LanguageDescription.matchFilename(languages, `file.${name.toLowerCase()}`);
}

/** The colours and the indent of a language, when its chunk is there. */
function useLanguage(name: string | undefined): Extension {
  const [, loaded] = useReducer((count: number) => count + 1, 0);
  const language = name === undefined ? null : languageOf(name);
  const support = language?.support;
  useEffect(() => {
    if (language === null || support !== undefined) return;
    let current = true;
    language.load().then(
      () => { if (current) loaded(); },
      (error: unknown) => { console.error(`CodeEditor: the colours for "${language.name}" did not load:`, error); },
    );
    return () => { current = false; };
  }, [language, support]);
  return support ?? NO_COLOURS;
}

/** One CodeMirror editor in `box`. `onChange` gets each text of a person. */
function useEditor(box: RefObject<HTMLElement | null>, text: string, settings: Extension, onChange: (text: string) => void) {
  const editor = useRef<EditorView | null>(null);
  const [setup] = useState(() => new Compartment());
  const [changes, changed] = useReducer((count: number) => count + 1, 0);
  const latest = useRef(onChange);
  useLayoutEffect(() => { latest.current = onChange; });

  useLayoutEffect(() => {
    if (box.current === null) return;
    const listener = EditorView.updateListener.of((update) => {
      if (!update.docChanged || update.transactions.some((change) => change.annotation(FROM_PARENT) === true)) return;
      latest.current(update.state.doc.toString());
      // A parent that keeps its text draws nothing new, so the part looks at `value` again.
      changed();
    });
    const view = new EditorView({ parent: box.current, state: EditorState.create({ extensions: [setup.of([]), FIXED, listener] }) });
    editor.current = view;
    return () => {
      editor.current = null;
      view.destroy();
    };
  }, [box, setup]);

  useLayoutEffect(() => { editor.current?.dispatch({ effects: setup.reconfigure(settings) }); }, [setup, settings]);

  useLayoutEffect(() => {
    const view = editor.current;
    const now = view?.state.doc.toString();
    if (view === null || now === undefined || now === text) return;
    const changes = view.state.changes(changesTo(now, text));
    // The lines on the screen stay there. CodeMirror does this by itself only until a person presses a line.
    const atTop = view.scrollDOM.scrollTop === 0;
    view.dispatch({
      changes,
      effects: atTop ? [] : view.scrollSnapshot().map(changes) ?? [],
      annotations: [FROM_PARENT.of(true), Transaction.addToHistory.of(false)],
    });
    // At the top, the snapshot holds the new lines. A person who writes there keeps the old ones, and a reader sees the new top.
    if (atTop && view.hasFocus && now !== "") view.scrollDOM.scrollTop = view.lineBlockAt(changes.mapPos(0, 1)).top;
  }, [text, changes]);
  return editor;
}

/**
 * Code with line numbers and colours. A person can read it, or change it too.
 * @match-words code editor, editable code, source editor, syntax highlight
 * @match-rule tag=pre + attr=contentEditable
 * @match-rule tag=code + attr=contentEditable
 * @program later: programs.frame
 */
function CodeEditor({ label, value, onValueChange, language, readOnly = false, wrap = false, line, flush = false, className }: CodeEditorProps) {
  const box = useRef<HTMLDivElement>(null);
  const help = useId();
  const support = useLanguage(language);
  const locked = readOnly || onValueChange === undefined;
  // CodeMirror ends each line with "\n". The text of a Windows file goes out as it came in.
  const windows = value.includes("\r\n");
  const text = value.replace(/\r\n?/gu, "\n");
  const settings = useMemo(() => [
    support,
    EditorState.readOnly.of(locked),
    wrap ? EditorView.lineWrapping : [],
    flush ? FLUSH_MARK : MARK,
    markLine(line),
    EditorView.contentAttributes.of({ "aria-label": label, ...(locked ? {} : { "aria-describedby": help }) }),
  ], [support, locked, wrap, flush, line, label, help]);
  const editor = useEditor(box, text, settings, (next) => { onValueChange?.(windows ? next.replaceAll("\n", "\r\n") : next); });

  const shown = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    const view = editor.current;
    if (view === null || line === shown.current) return;
    shown.current = undefined;
    if (!hasLine(view.state, line)) return;
    shown.current = line;
    view.dispatch({ effects: EditorView.scrollIntoView(view.state.doc.line(line).from, { y: "center" }) });
  }, [editor, line, text]);
  useLayoutEffect(() => () => { shown.current = undefined; }, []);

  return (
    <div ref={box} className={clsx("flex min-h-0 min-w-0 flex-col [:where(&)]:h-full", flush ? "bg-well" : "rounded-md border border-input brne-well", className)} data-brne="code-editor">
      {locked ? null : <span id={help} hidden>Tab indents the line. Escape and then Tab leaves the editor.</span>}
    </div>
  );
}

export { CodeEditor };
