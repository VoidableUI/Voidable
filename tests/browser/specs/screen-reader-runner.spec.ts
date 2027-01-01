// SPDX-License-Identifier: MIT
//
// The screen-reader runner (screen-readers/runner.ts) against a scripted fake
// screen reader, so its searching, marks, polling and failure messages are
// checked on any machine. The fake "speaks" canned phrases in the styles of
// VoiceOver and NVDA. No page is needed for these scenarios.
import { test, expect } from '@playwright/test';
import type { Scenario } from '../screen-readers/facts';
import { voiceOverReader, type Reader } from '../screen-readers/readers';
import { runScenario } from '../screen-readers/runner';
import { SpeechLog } from '../screen-readers/speech-log';

/** A screen reader that reads a fixed list of items in order and reacts to activation with canned speech. */
function fake(items: string[], onAct: Record<string, string> = {}): Reader & { cursor: number } {
  const spoken: string[] = [];
  const r = {
    name: 'NVDA' as const,
    cursor: -1,
    async move() {
      r.cursor = Math.min(r.cursor + 1, items.length - 1);
      spoken.push(items[r.cursor]);
    },
    async act() {
      const said = onAct[items[r.cursor]];
      if (said) spoken.push(said);
    },
    async restart() { r.cursor = -1; },
    async press() {},
    async type() {},
    async cell() {},
    log: async () => [...spoken],
    version: () => 'fake',
  };
  return r;
}

const page = undefined as never;
const checkbox: Scenario = {
  id: 'fake-checkbox',
  title: 'x',
  page: '/sr-controls',
  steps: [
    { reach: { role: 'checkbox', name: 'Accept the terms', checked: false }, by: 'control' },
    { act: true },
    { hear: { role: 'checkbox', name: 'Accept the terms', checked: true } },
  ],
};

test('finds an element past extra announcements, then hears the new state', async () => {
  const reader = fake(['Preferences, heading, level 1', 'Accept the terms, check box, not checked'], { 'Accept the terms, check box, not checked': 'checked' });
  const transcript = await runScenario(reader, page, checkbox);
  expect(transcript.map((t) => t.step.split('. ')[0])).toEqual(['1', '2', '3']);
  expect(transcript[0].phrases).toContain('Accept the terms, check box, not checked');
  expect(transcript[1].phrases).toEqual(['checked']);
});

test('names the missing state when the element is reached but says the wrong thing', async () => {
  const reader = fake(['Accept the terms, check box, checked']);
  await expect(runScenario(reader, page, checkbox)).rejects.toThrow(/lacked: unchecked \/ off/);
});

test('says what it heard when the element is never reached', async () => {
  const reader = fake(['Preferences, heading, level 1', 'Plan, group']);
  const err = await runScenario(reader, page, checkbox).catch((e: Error) => e);
  expect((err as Error).message).toMatch(/never reached checkbox "Accept the terms"/);
  expect((err as Error).message).toMatch(/Plan, group/);
  expect((err as Error & { transcript?: unknown[] }).transcript).toHaveLength(1);
});

test('fails when an announcement the action should cause never comes', async () => {
  test.setTimeout(30_000);
  const reader = fake(['Accept the terms, check box, not checked']);
  await expect(runScenario(reader, page, checkbox)).rejects.toThrow(/nothing spoken matched checkbox "Accept the terms"/);
});

test('switches to focus mode and back where the steps say so', async () => {
  const calls: string[] = [];
  const reader: Reader = {
    ...fake(['Clear after, combo box, collapsed']),
    press: async (key) => void calls.push(key),
    focusMode: async () => void calls.push('focus mode'),
    leaveFocusMode: async () => void calls.push('browse mode'),
  };
  await runScenario(reader, page, { ...checkbox, steps: [{ mode: 'focus' }, { press: 'ArrowDown' }, { mode: 'browse' }] });
  expect(calls).toEqual(['focus mode', 'ArrowDown', 'browse mode']);
});

/** VoiceOver as Guidepup gives it (`commands`: what it logged for each command) beside what the recorder hears. */
function voiceOver(commands: string[], recorded: string[]): Reader {
  const log: string[] = [];
  const command = async () => void log.push(commands.shift() ?? '');
  const vo = { keyboardCommands: {}, perform: command, act: command, spokenPhraseLog: async () => log };
  return voiceOverReader(vo as unknown as Parameters<typeof voiceOverReader>[0], { take: () => recorded.splice(0), stop() {} });
}
const menu: Scenario = {
  id: 'fake-menu',
  title: 'x',
  page: '/sr-menu',
  steps: [{ reach: { role: 'button', name: 'Actions' }, by: 'control' }, { act: true }, { hear: { role: 'menuitem', name: 'Rename', position: { n: 1, of: 3, within: 'x' } } }],
};

test('VoiceOver: hears a phrase that another one replaced before Guidepup looked', async () => {
  const recorded: string[] = [];
  const reader = voiceOver(['Actions menu pop up button', 'Actions menu pop up button'], recorded);
  const { act } = reader;
  reader.act = async () => {
    await act();
    recorded.push('Rename menu item (1 of 3)', 'Actions menu pop up button');
  };
  await runScenario(reader, page, menu);
});

test('VoiceOver: hears what is said after the command has ended, and not what was said before it', async () => {
  const recorded: string[] = [];
  const reader = voiceOver(['Actions menu pop up button', ''], recorded);
  const { act } = reader;
  reader.act = async () => {
    await act();
    setTimeout(() => recorded.push('Rename menu item (1 of 3)'), 600);
  };
  await runScenario(reader, page, menu);

  test.setTimeout(30_000);
  const stale: string[] = [];
  const early = voiceOver(['Actions menu pop up button', ''], stale);
  const { move } = early;
  early.move = async (by) => {
    await move(by);
    stale.push('Rename menu item (1 of 3)');
  };
  await expect(runScenario(early, page, menu)).rejects.toThrow(/nothing spoken matched menuitem "Rename"/);
});

test('VoiceOver: a phrase that Guidepup and the recorder both have is logged once', () => {
  const speech = new SpeechLog();
  const commands = ['Actions button. You are currently on a button.'];
  expect(speech.add(commands, ['Actions   button'])).toEqual(commands);
  // The recorder delivers the last phrase of that command late, then something new.
  expect(speech.add(commands, ['You are currently on a button.\n', 'missing value', 'Rename menu item'])).toEqual([...commands, 'Rename menu item']);
  // What only the recorder has comes before the command's own entry. Part of a phrase is not the phrase.
  commands.push('Duplicate menu item');
  expect(speech.add(commands, ['Duplicate', 'Duplicate menu item']).slice(2)).toEqual(['Duplicate', 'Duplicate menu item']);
});

test('a modal that leaks background content is reported', async () => {
  const reader = fake(['Profile settings, dialog', 'Background action, button']);
  const scenario: Scenario = {
    id: 'fake-dialog',
    title: 'x',
    page: '/sr-dialog',
    steps: [{ walk: 2, unreachable: { role: 'button', name: 'Background action' } }],
  };
  await expect(runScenario(reader, page, scenario)).rejects.toThrow(/must be unreachable/);
});

test('starts again from the top once when quick navigation is stuck past the element', async () => {
  // The cursor begins past the checkbox: the same last phrase repeats until the reader is sent back to the start.
  const reader = fake(['Accept the terms, check box, not checked', 'Last form element Increase Seats button']);
  reader.cursor = 1;
  const scenario: Scenario = { id: 'fake-restart', title: 'x', page: '/sr-controls', steps: [{ reach: { role: 'checkbox', name: 'Accept the terms', checked: false }, by: 'control' }] };
  await runScenario(reader, page, scenario);
});

test('speech appended to the last phrase after an action still counts as spoken since it', async () => {
  const spoken = ['Edit profile, button'];
  const reader = { ...fake(['Edit profile, button']), log: async () => [...spoken], async act() { spoken[spoken.length - 1] += '. Profile settings, dialog'; } };
  const scenario: Scenario = {
    id: 'fake-grow',
    title: 'x',
    page: '/sr-dialog',
    steps: [{ reach: { role: 'button', name: 'Edit profile' }, by: 'control' }, { act: true }, { hear: { role: 'dialog', name: 'Profile settings' } }],
  };
  await runScenario(reader, page, scenario);
});
