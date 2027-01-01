// SPDX-License-Identifier: MIT
//
// Select, combobox and multiselect, in their explicit-parts markup (#52): a native
// <select> inside void-select, and the options in the content part of the other two
// (tests/browser/pages/sr-pickers.html). The highlighted option of a combobox is its
// aria-activedescendant and is not selected; aria-selected marks the chosen one.
import type { Scenario } from './facts';

export const pickerScenarios: Scenario[] = [
  {
    id: 'select',
    title: 'A select announces its label, and the option chosen by typing',
    page: '/sr-pickers',
    steps: [
      { reach: { role: 'combobox', name: 'Country' }, by: 'control' },
      { act: true },
      { type: 'Aus' },
      { hear: { role: 'combobox', name: 'Country', value: 'Australia', spoken: [/australia/] } },
    ],
  },
  {
    id: 'combobox',
    title: 'A combobox announces expanded, the highlighted option as you arrow, and the chosen value',
    page: '/sr-pickers',
    steps: [
      // A combobox opens when it takes focus (void-open reason "focus"), so VoiceOver, which focuses it, says
      // "expanded", not "collapsed". The tree replay checks the state before it focuses the element.
      { reach: { role: 'combobox', name: 'Framework', expanded: false, spoken: { VoiceOver: [/combo ?box/] } }, by: 'control' },
      { act: true },
      { hear: { role: 'combobox', name: 'Framework', expanded: true } },
      { press: 'ArrowDown' },
      { hear: { role: 'option', name: 'React', selected: false, position: { n: 1, of: 3, within: '#framework' } } },
      { press: 'ArrowDown' },
      { hear: { role: 'option', name: 'Vue', selected: false, position: { n: 2, of: 3, within: '#framework' } } },
      { press: 'Enter' },
      { hear: { role: 'combobox', name: 'Framework', expanded: false, value: 'Vue', spoken: [/vue/] } },
    ],
  },
  {
    id: 'combobox-manual',
    title: 'A search-only combobox stays collapsed until text is typed, then announces the options found',
    page: '/sr-combobox-manual',
    steps: [
      { reach: { role: 'combobox', name: 'Assignee', expanded: false, spoken: { VoiceOver: [/combo ?box/] } }, by: 'control' },
      { act: true },
      { type: 'gr' },
      { hear: { role: 'status', text: '2 options available', spoken: [/2 options/] } },
      { press: 'ArrowDown' },
      { hear: { role: 'option', name: 'Grace Hopper', selected: false, position: { n: 1, of: 2, within: '#assignee' } } },
      { press: 'Enter' },
      { hear: { role: 'combobox', name: 'Assignee', expanded: false, value: 'Grace Hopper', spoken: [/grace hopper/] } },
    ],
  },
  {
    id: 'combobox-select-only',
    title: 'A select-only combobox announces an option with its second text, the chosen value, and its clear button',
    page: '/sr-pickers',
    readerIssues: { VoiceOver: { key: 'untracked:voiceover-select-only-value', detail: 'After Enter chose 24 hours VoiceOver said only "You are currently on a selectable (null), inside of a list box." and never the value.' } },
    steps: [
      { reach: { role: 'combobox', name: 'Clear after', expanded: false, value: '', spoken: { VoiceOver: [/combo ?box/], NVDA: [/collapsed/] } }, by: 'control' },
      // NVDA got here by quick navigation, in browse mode, where ArrowDown moves its own cursor and never reaches the
      // field. Focus mode passes keys on; `act` would open the list, and ArrowDown is to open it here.
      { mode: 'focus' },
      { press: 'ArrowDown' },
      { hear: { role: 'option', name: '30 minutes Until 10:30', selected: false, position: { n: 1, of: 3, within: '#after' }, spoken: [/30 minutes/] } },
      { press: 'ArrowDown' },
      { hear: { role: 'option', name: '24 hours Until tomorrow', selected: false, position: { n: 2, of: 3, within: '#after' }, spoken: [/24 hours/] } },
      { press: 'Enter' },
      { hear: { role: 'combobox', name: 'Clear after', expanded: false, value: '24 hours', spoken: [/24 hours/] } },
      // Quick navigation needs browse mode: in focus mode its key is typed into the field.
      { mode: 'browse' },
      { reach: { role: 'button', name: 'Clear' }, by: 'control' },
    ],
  },
  {
    id: 'multiselect',
    title: 'A multiselect announces expanded and each option as it is chosen',
    page: '/sr-pickers',
    readerIssues: { VoiceOver: { key: 'untracked:voiceover-multiselect-selection', detail: 'After Enter chose CSS VoiceOver said only "You are currently on a selectable (null), inside of a list box."; NVDA said "selected".' } },
    steps: [
      { reach: { role: 'combobox', name: 'Skills', expanded: false }, by: 'control' },
      { act: true },
      { press: 'ArrowDown' },
      // Already open from focus: VoiceOver says the highlighted option here, not a state change.
      { hear: { role: 'combobox', name: 'Skills', expanded: true, spoken: [/css/, /1 of 3/] } },
      { press: 'Enter' },
      // VoiceOver says nothing about the selection ("You are currently on a selectable (null), inside of a list box"); NVDA says only "selected".
      { hear: { role: 'option', name: 'CSS', selected: true, position: { n: 1, of: 3, within: '#skills' }, spoken: { NVDA: [/selected/] } } },
    ],
  },
  {
    id: 'combobox-groups',
    title: 'A combobox with option groups announces each option as you arrow from one group into the next',
    page: '/sr-option-groups',
    steps: [
      { reach: { role: 'combobox', name: 'Model', expanded: false, spoken: { VoiceOver: [/combo ?box/] } }, by: 'control' },
      { act: true },
      { press: 'ArrowDown' },
      // Where a reader says the group's name (and whether it does) differs; the speech must carry the option, the tree the group.
      { hear: { role: 'option', name: 'Large', selected: false, group: { role: 'group', name: 'Curated' }, spoken: [/large/] } },
      { press: 'ArrowDown' },
      { hear: { role: 'option', name: 'Local', selected: false, group: { role: 'group', name: 'Discovered' }, spoken: [/local/] } },
      { press: 'Enter' },
      { hear: { role: 'combobox', name: 'Model', expanded: false, value: 'Local', spoken: [/local/] } },
    ],
  },
  {
    id: 'multiselect-groups',
    title: 'A multiselect with option groups announces each option as you arrow from one group into the next',
    page: '/sr-option-groups',
    steps: [
      { reach: { role: 'combobox', name: 'Bands', expanded: false }, by: 'control' },
      { act: true },
      { press: 'ArrowDown' },
      { hear: { role: 'option', name: 'X band', group: { role: 'group', name: 'Downlink' }, spoken: [/x band/] } },
      { press: 'ArrowDown' },
      { hear: { role: 'option', name: 'S band', group: { role: 'group', name: 'Uplink' }, spoken: [/s band/] } },
    ],
  },
];
