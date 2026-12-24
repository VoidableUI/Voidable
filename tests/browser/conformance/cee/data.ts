// SPDX-License-Identifier: MIT
//
// What every fixture app passes to its elements, and the contract between an
// app and specs/custom-elements-everywhere.spec.ts.
import type { BarChartData } from '@voidable/ui/components/bar-chart';

/** Each app sets window.mountView; every view has the same ids in every framework. */
export type View = 'no-children' | 'children' | 'rerender' | 'views' | 'properties' | 'imperative' | 'declarative';
declare global {
  interface Window {
    mountView: (view: View) => void;
  }
}

export const bool = true;
export const num = 42;
export const str = 'Voidable';
export const arr = ['V', 'o', 'i', 'd'];
export const obj: BarChartData = { series: [{ name: 'Sales', values: [3, 5] }], labels: ['Mon', 'Tue'] };
/** `maxRows` of <void-textarea>: no void-* element has an object property with a camelCase name. */
export const camel = 6;
