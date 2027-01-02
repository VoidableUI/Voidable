// SPDX-License-Identifier: MIT
//
// What a person does to the editor, before the engine sees it: keys, and what comes from the clipboard or is
// dropped. Nothing of this is left to the browser, which would load every picture in what it puts in.
import { baseKeymap, chainCommands, exitCode } from 'prosemirror-commands';
import { type Command, Plugin, Selection } from 'prosemirror-state';
import { goToNextCell } from 'prosemirror-tables';
import type { EditorView } from 'prosemirror-view';
import { commands, hardBreak, indent, leaveBlockOnEmptyLine, outdent, placeOf, splitItem } from './commands.js';
import type { EditorHost } from './host.js';
import { type EditorAction, editorAction } from './keys.js';
import { schema } from './schema.js';

const actions: Record<Exclude<EditorAction, 'leave'>, Command> = {
  undo: commands.undo(undefined),
  redo: commands.redo(undefined),
  newBlock: chainCommands(leaveBlockOnEmptyLine, splitItem, baseKeymap.Enter!),
  lineBreak: chainCommands(exitCode, hardBreak),
  bold: commands.bold(undefined),
  italic: commands.italic(undefined),
  strike: commands.strike(undefined),
  code: commands.code(undefined),
  toggleTask: commands.toggleTask(undefined),
  indent,
  outdent,
  nextCell: goToNextCell(1),
  previousCell: goToNextCell(-1),
};
/** What a browser's own menu can ask for. */
const native: Record<string, 'undo' | 'redo' | 'bold' | 'italic' | 'strike'> = {
  historyUndo: 'undo',
  historyRedo: 'redo',
  formatBold: 'bold',
  formatItalic: 'italic',
  formatStrikeThrough: 'strike',
};

/** Puts in what a clipboard or a drop holds, where the selection is. */
function take(view: EditorView, data: DataTransfer | null): void {
  if (!data || !view.editable) return;
  const html = data.getData('text/html');
  const text = data.getData('text/plain') || data.getData('text/uri-list').replace(/\r?\n/g, ' ');
  // In the Markdown itself and in code only the text counts.
  const event = new Event('paste') as ClipboardEvent;
  if (html && view.state.schema === schema && !view.state.selection.$from.parent.type.spec.code) {
    try {
      view.pasteHTML(html, event);
      return;
    } catch (error) {
      // A page with Trusted Types that does not allow the policies: the text is better than nothing.
      if (!(error instanceof TypeError)) throw error;
    }
  }
  if (text) view.pasteText(text, event);
}

/** The keys and the input of one editor, for both of its views. */
export class EditorInput {
  /** Escape was pressed: the next Tab leaves. */
  private _leaving = false;
  /** The Escape that is being handled came after another one. */
  private _again = false;
  /** This Tab belongs to the browser. */
  private _passing = false;
  /** A key with Ctrl or Cmd is being handled. */
  private _chord = false;

  constructor(private readonly _host: EditorHost) {
    // On the element, so that it holds for the boxes and buttons in the text as well.
    _host.addEventListener('keydown', (event) => this._before(event), true);
    _host.addEventListener('pointerdown', () => (this._leaving = false));
    _host.addEventListener('focusout', () => (this._leaving = false));
  }

  private _before(event: KeyboardEvent): void {
    if (['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
    this._passing = this._leaving && event.key === 'Tab';
    if (this._passing) this._letGo();
    this._again = this._leaving;
    this._leaving = editorAction(this._host, event, null) === 'leave';
    this._chord = event.ctrlKey || event.metaKey;
    setTimeout(() => (this._passing = this._chord = false));
  }

  /** Takes the boxes and buttons in the text out of the tab order while the browser looks for the next place. */
  private _letGo(): void {
    const stops = [...this._host.querySelectorAll<HTMLElement>('a[href], button, input, [tabindex]')].filter((stop) => stop.tabIndex >= 0 && !stop.matches('.ProseMirror'));
    const before = stops.map((stop) => stop.getAttribute('tabindex'));
    for (const stop of stops) stop.tabIndex = -1;
    setTimeout(() => stops.forEach((stop, i) => (before[i] === null ? stop.removeAttribute('tabindex') : stop.setAttribute('tabindex', before[i]!))));
  }

  readonly plugin = new Plugin({
    props: {
      handleKeyDown: (view, event) => {
        if (this._passing) return false;
        const place = view.state.schema === schema ? placeOf(view.state) : null;
        const action = editorAction(this._host, event, place);
        // Where Tab is taken, the first Escape is for that, and not for a dialog the editor is in.
        if (action === 'leave') return place !== null && !this._again;
        // An action that is turned off leaves the key without one.
        if (!action) return event.key === 'Enter' && !event.ctrlKey && !event.metaKey && !event.altKey;
        const command = view.state.schema === schema ? actions[action] : action === 'newBlock' ? baseKeymap.Enter! : action === 'undo' || action === 'redo' ? actions[action] : null;
        if (!command) return false;
        const done = command(view.state, view.dispatch, view);
        // Tab on an item that cannot go further in does nothing, and does not leave by surprise.
        return done || action === 'indent' || action === 'outdent';
      },
      // Nothing was left of it once it was cleaned: then the selected words stay.
      handlePaste: (_view, _event, slice) => slice.size === 0,
      handleDOMEvents: {
        paste: (view, event) => {
          event.preventDefault();
          take(view, event.clipboardData);
          return true;
        },
        drop: (view, event) => {
          if (view.dragging) return false; // from this editor: the engine moves it
          event.preventDefault();
          const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
          if (!at || !view.editable) return true;
          view.dispatch(view.state.tr.setSelection(Selection.near(view.state.doc.resolve(at.pos))));
          view.focus();
          take(view, event.dataTransfer);
          return true;
        },
        beforeinput: (view, event) => {
          if (/^insertFrom(Paste|Drop|Yank)/.test(event.inputType)) {
            event.preventDefault();
            take(view, event.dataTransfer);
            return true;
          }
          if (!/^(history|format)/.test(event.inputType)) return false;
          event.preventDefault();
          const action = native[event.inputType];
          // By key it is only done if the key is bound, and then it was done already.
          if (action && !this._chord && (view.state.schema === schema || event.inputType.startsWith('history'))) actions[action](view.state, view.dispatch, view);
          return true;
        },
      },
    },
  });
}
