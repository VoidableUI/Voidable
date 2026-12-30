/**
 * Pausing a media element so that it stays paused.
 *
 * WebKit undoes a `pause()` made while the element seeks: when the seek ends (or up to some 50 ms round it, longer on a
 * busy machine) it plays on by itself, sometimes twice, with a `play` event and no call of `play()`. Pausing once more
 * at `seeked` can be too early. So the element is paused again whenever it starts by itself, until a second after the
 * seek. Whoever really plays it ends that at once: a call of its `play()`, or the user on its native controls.
 */

/** How long after the pause, the end of the seek or the last start by itself the element is still watched, in ms. */
const WATCH = 1000;

/** The holds going on, by element: a second one takes the place of the first. */
const holds = new WeakMap<HTMLMediaElement, () => void>();

/** Pauses `media`, and pauses it again when the engine takes that back. */
export function holdPause(media: HTMLMediaElement): void {
  holds.get(media)?.();
  const settled = media.paused && !media.seeking;
  media.pause();
  if (settled) return;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const watch = (): void => {
    clearTimeout(timer);
    // A seek may take as long as the network does: the time runs from its end.
    if (!media.seeking) timer = setTimeout(release, WATCH);
  };
  const onPlay = (): void => {
    // Chromium reports no press on its native controls, but the focus is there.
    if (media.matches(':active, :focus-within')) return release();
    media.pause();
    watch();
  };
  // A `play` event does not say who asked for it, so for this moment the element's own `play()` does.
  const own = Object.getOwnPropertyDescriptor(media, 'play');
  const play = (): Promise<void> => {
    release();
    return media.play();
  };
  const release = (): void => {
    clearTimeout(timer);
    holds.delete(media);
    media.removeEventListener('play', onPlay);
    media.removeEventListener('seeked', watch);
    for (const type of ['pointerdown', 'keydown', 'emptied']) media.removeEventListener(type, release, true);
    // Replaced by someone else in the meantime: theirs stays.
    if (media.play !== play) return;
    if (own) Object.defineProperty(media, 'play', own);
    else delete (media as Partial<HTMLMediaElement>).play;
  };

  holds.set(media, release);
  media.addEventListener('play', onPlay);
  media.addEventListener('seeked', watch);
  for (const type of ['pointerdown', 'keydown', 'emptied']) media.addEventListener(type, release, true);
  Object.defineProperty(media, 'play', { value: play, configurable: true, writable: true });
  watch();
}
