import { html } from 'lit';
import { property } from 'lit/decorators.js';
import { VoidElement } from '../base.js';
import { checkMark } from '../check-mark.js';
import { msg } from '../messages.js';
import { ProjectionController } from '../projection.js';

/**
 * A task of a `<void-checklist>` that nobody can tick here, because somebody else or a program finishes it: a round
 * mark and the task as text. It is no control. A task the user ticks is a `<void-checkbox>` in the same place.
 */
export class VoidChecklistTask extends VoidElement {
  /** The task is finished: the mark is filled and has a check, and the text is quiet. Set it when the state changes. */
  @property({ type: Boolean, reflect: true }) done = false;

  // The author's text stays on the host, after the mark, as in a checkbox.
  protected readonly _projection = new ProjectionController(this, {
    regions: [{ name: 'label', target: 'after' }],
  });

  render() {
    const word = msg(this, this.done ? 'checklistTask.done' : 'checklistTask.open');
    return html`<span class="void-checklist-task-mark" role="img" aria-label=${word}>${this.done ? checkMark() : ''}</span>`;
  }
}

if (!customElements.get('void-checklist-task')) {
  customElements.define('void-checklist-task', VoidChecklistTask);
}

declare global {
  interface HTMLElementTagNameMap {
    'void-checklist-task': VoidChecklistTask;
  }
}
