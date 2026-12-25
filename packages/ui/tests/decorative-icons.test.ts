// @vitest-environment happy-dom
//
// The icons a component draws itself say nothing its name or state does not: they are hidden from
// assistive technology.
import { afterEach, describe, expect, it } from 'vitest';
import type { VoidElement } from '../src/base.js';
import '../src/components/action-input.js';
import '../src/components/checkbox.js';
import '../src/components/number-input.js';
import '../src/components/stepper.js';

const icons = ['copy', 'search', 'send', 'eye', 'eye-off', 'check', 'x', 'arrow-right', 'clipboard', 'unknown'];

const cases: [markup: string, drawings: number][] = [
  ['<void-stepper value="2" steps="Cart,Shipping,Payment"></void-stepper>', 2],
  ['<void-checkbox checked>Checked</void-checkbox>', 1],
  ['<void-checkbox indeterminate>Some</void-checkbox>', 1],
  ['<void-number-input value="3"></void-number-input>', 2],
  ...icons.map((icon): [string, number] => [`<void-action-input icon="${icon}"></void-action-input>`, 1]),
];

afterEach(() => { document.body.innerHTML = ''; });

describe('decorative icons', () => {
  it.each(cases)('%s hides what it draws', async (markup, drawings) => {
    document.body.innerHTML = markup;
    await (document.body.firstElementChild as VoidElement).updateComplete;
    const svgs = [...document.querySelectorAll('svg')];
    expect(svgs).toHaveLength(drawings);
    expect(svgs.map((svg) => svg.getAttribute('aria-hidden'))).toEqual(svgs.map(() => 'true'));
  });
});
