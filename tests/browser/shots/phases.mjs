// SPDX-License-Identifier: MIT
//
// Where the time of a comparison goes, and what stops one that hangs.
//
// Every step of a comparison runs as a named phase with a limit. The duration of each is printed as it
// ends, and all of them are in `lines()` for the summary. A phase that passes its limit, or that takes
// photographs and stalls for `STALLED` minutes, is stopped and fails with its name and the images it was
// still working on, long before the job's own limit would end the run without a word.
import { spawn } from 'node:child_process';

/** An image takes a second or two. When one takes this many minutes, or none starts or ends for as long, the phase hangs. */
export const STALLED = 3;

/** 75 -> "1 min 15 s". */
export function duration(ms) {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

export class Phases {
  /** [{ name, ms, images?, failed? }], in the order they ended. */
  done = [];
  #busy = new Map();
  #log;
  #stalled;
  #moved = 0;

  constructor({ log = console.log, stalled = STALLED } = {}) {
    this.#log = log;
    this.#stalled = stalled;
  }

  /**
   * Runs `work(signal)` as the phase `name` and resolves to its result. After `minutes`, or when a
   * phase that takes photographs stalls, the signal aborts and the phase rejects, whether or not the work reacts to the signal. `images(result)` counts the
   * photographs of the phase, so that the time of one can be told.
   */
  async run(name, minutes, work, { images = null } = {}) {
    const started = Date.now();
    const controller = new AbortController();
    const entry = { name, ms: 0 };
    this.#busy.clear();
    this.#moved = started;
    let timer;
    let watch;
    const limit = new Promise((_, reject) => {
      const stop = (why) => {
        const working = this.busy();
        reject(new Error(`the phase "${name}" was stopped: ${why}${working.length ? `. Still working on: ${working.join(', ')}` : ''}`));
        controller.abort();
      };
      timer = setTimeout(() => stop(`it reached its limit of ${minutes} min`), minutes * 60_000);
      const stalled = this.#stalled * 60_000;
      const check = () => {
        if ([...this.#busy.values()].some(({ since }) => Date.now() - since > stalled)) stop(`an image took more than ${this.#stalled} min`);
        else if (Date.now() - this.#moved > stalled) stop(`it had finished its images and did not end for ${this.#stalled} min`);
      };
      if (images) watch = setInterval(check, Math.min(5000, stalled / 2));
    });
    try {
      const result = await Promise.race([work(controller.signal), limit]);
      if (images) entry.images = images(result);
      return result;
    } catch (err) {
      entry.failed = true;
      throw err;
    } finally {
      clearTimeout(timer);
      clearInterval(watch);
      entry.ms = Date.now() - started;
      this.done.push(entry);
      this.#log(`== phase ${this.#line(entry)}`);
    }
  }

  /** Says that the running phase works on `label`; call the result when it is finished. */
  start(label) {
    const key = Symbol(label);
    this.#moved = Date.now();
    this.#busy.set(key, { label, since: this.#moved });
    return () => {
      this.#moved = Date.now();
      this.#busy.delete(key);
    };
  }

  /** What is being worked on, the longest first. */
  busy() {
    return [...this.#busy.values()].sort((a, b) => a.since - b.since).map(({ label, since }) => `${label} (for ${duration(Date.now() - since)})`);
  }

  #line({ name, ms, images, failed }) {
    return `${name}: ${duration(ms)}${images ? `, ${images} images, ${Math.round(ms / images)} ms each` : ''}${failed ? ' (failed)' : ''}`;
  }

  /** One line for each phase that ended, and the total. */
  lines() {
    return [...this.done.map((e) => this.#line(e)), `total: ${duration(this.done.reduce((sum, e) => sum + e.ms, 0))}`];
  }
}

/** Runs a command; when `signal` aborts, stops it and everything it started. */
export function command(cmd, args, { cwd, env = {}, signal }) {
  return new Promise((ok, fail) => {
    // A process group of its own, so that the children of mise and pnpm are stopped with them.
    const child = spawn(cmd, args, { cwd, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, ...env }, detached: true });
    const stop = () => {
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        // It ended by itself.
      }
    };
    // Ctrl-C reaches only our own group.
    const interrupted = (name) => {
      stop();
      process.kill(process.pid, name);
    };
    signal?.addEventListener('abort', stop, { once: true });
    for (const name of ['SIGINT', 'SIGTERM']) process.once(name, interrupted);
    child.on('error', fail);
    child.on('exit', (code) => {
      signal?.removeEventListener('abort', stop);
      for (const name of ['SIGINT', 'SIGTERM']) process.off(name, interrupted);
      if (code === 0) ok();
      else fail(new Error(`${cmd} ${args.join(' ')} failed in ${cwd}`));
    });
  });
}
