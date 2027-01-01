import { html } from 'lit';

/** The check drawn in a checkbox and in the mark of a finished task: one drawing, so that the two look the same. */
export const checkMark = () =>
  html`<svg aria-hidden="true" viewBox="0 0 12 12" fill="none"><path d="M2.5 6l2.5 2.5 4.5-5" stroke="currentColor" stroke-width="var(--void-icon-stroke-width)" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
