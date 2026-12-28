// SPDX-License-Identifier: MIT
//
// Everything VoiceOver said, in one log that only grows.
//
// Guidepup alone misses speech in two ways. It reads VoiceOver's last phrase only while one of its commands runs, so
// what is said later is in no log, however long a step waits. And it reads it every 50 ms or slower, so a phrase
// that is soon followed by another is often never seen: when a menu opens, VoiceOver says the item that took focus
// and about 0.1 s later reads the button again (a menu button in plain HTML gets the same).
//
//   recordSpeech()   one process beside Guidepup that prints every change of the last phrase
//   SpeechLog        joins what it printed with Guidepup's own log
import { spawn } from 'node:child_process';

export interface SpeechRecorder {
  /** The phrases said since the last call, in order. */
  take(): string[];
  stop(): void;
}

/** Ends a phrase in the recorder's output: a phrase can hold line breaks. */
const END = '\x1e';

// Ends by itself when VoiceOver does. It asks whether VoiceOver runs first, because `tell` would start it.
const SCRIPT = `set previous to ""
repeat while application "VoiceOver" is running
  try
    tell application "VoiceOver" to set phrase to content of last phrase
    if phrase is not previous then
      set previous to phrase
      log phrase & (character id 30)
    end if
  end try
  delay 0.02
end repeat`;

/** Starts recording a VoiceOver that is running. `warn` is told when recording ends before `stop()`. */
export function recordSpeech(warn: (line: string) => void): SpeechRecorder {
  let phrases: string[] = [];
  let rest = '';
  let stopped = false;
  const child = spawn('/usr/bin/osascript', ['-e', SCRIPT], { stdio: ['ignore', 'ignore', 'pipe'] });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (data: string) => {
    const parts = (rest + data).split(END);
    rest = parts.pop() ?? '';
    phrases.push(...parts);
  });
  child.on('error', (e) => warn(`speech is not recorded between commands: ${e.message}`));
  child.on('exit', (code) => {
    if (!stopped) warn(`the speech recorder ended early (exit code ${code}): ${rest.trim() || 'no message'}`);
  });
  return {
    take() {
      const out = phrases;
      phrases = [];
      return out;
    },
    stop() {
      stopped = true;
      child.kill();
    },
  };
}

/** As Guidepup cleans the phrases of its own log, so that the two compare. */
const clean = (phrase: string) =>
  phrase
    .trim()
    .replace(/^missing value$/, '')
    .replaceAll('@VOModifier()', 'Control-Option')
    .replace(/\s\s+/g, ' ');

/** Whether `entry`, the phrases of one command joined with ". ", has `phrase` as one of them. */
const has = (entry: string, phrase: string) => `. ${entry}. `.includes(`. ${phrase}. `);

export class SpeechLog {
  private readonly entries: string[] = [];
  private taken = 0;

  /**
   * Adds what is new in Guidepup's log (one entry for each command) and what was recorded since the last call, and
   * returns the whole log. A recorded phrase that Guidepup has too is logged once; so is one that the recorder
   * delivers just after the command it belongs to was logged.
   */
  add(commands: readonly string[], recorded: readonly string[]): string[] {
    const fresh = commands.slice(this.taken);
    this.taken = commands.length;
    const known = [...this.entries.filter(Boolean).slice(-1), ...fresh];
    const missed = recorded.map(clean).filter((phrase) => phrase && !known.some((entry) => has(entry, phrase)));
    this.entries.push(...missed, ...fresh);
    return [...this.entries];
  }
}
