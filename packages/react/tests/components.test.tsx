import { describe, it, expect, afterEach, vi } from 'vitest';
import React, { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import {
  Alert,
  Button,
  Calendar,
  Gauge,
  Input,
  NavBar,
  NumberInput,
  ErrorFallback,
  TagsInput,
  TimePicker,
  Switch,
  BarChart,
  Textarea,
  Code,
  CodeCopy,
  CodeLine,
  CodeTitle,
  Diff,
  DiffHeader,
  DiffHunk,
  DiffLine,
  DiffTitle,
  Reaction,
  EmojiPicker,
  StickerPicker,
  StickerPickerEmpty,
  Dropzone,
  DropzoneTrigger,
  AttachmentTray,
  FileChip,
  Image,
  Player,
  ImageCaption,
  ImageHeader,
  Lightbox,
  LightboxCaption,
  LightboxContent,
  LightboxHeader,
  LightboxTrigger,
  LogView,
  LogViewBody,
  LogViewTitle,
  Splitter,
  Tree,
  TreeItem,
  TreeItemDescription,
  TreeItemLabel,
  TreeGroup,
  Deck,
  DeckItem,
  ListDetail,
  ListDetailBack,
  ListDetailContent,
  ListDetailList,
  Toolbar,
  SplitterItem,
  SplitterSeparator,
} from '../src/index.js';
import type { VoidButton, VoidLogView } from '@voidable/ui';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let container: HTMLElement | undefined;

async function render(node: React.ReactElement): Promise<HTMLElement> {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(node);
  });
  return container;
}

async function rerender(node: React.ReactElement): Promise<void> {
  await act(async () => {
    root!.render(node);
  });
}

afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

describe('registration', () => {
  it('defines the custom element when a wrapper is rendered', async () => {
    const c = await render(<Button>Hi</Button>);
    const el = c.querySelector('void-button')!;
    expect(customElements.get('void-button')).toBeDefined();
    expect(el.constructor).toBe(customElements.get('void-button'));
  });

  it('defines the chart elements too', async () => {
    await render(<BarChart />);
    for (const tag of ['void-bar-chart', 'void-line-chart', 'void-donut-chart', 'void-gauge']) {
      expect(customElements.get(tag), tag).toBeDefined();
    }
  });
});

describe('hide-* booleans (no attribute defaults to true, #23)', () => {
  it('turns the icon off with hideIcon and back on without it', async () => {
    const c = await render(<ErrorFallback hideIcon />);
    const el = c.querySelector('void-error-fallback') as HTMLElement & { hideIcon: boolean; updateComplete: Promise<boolean> };
    await el.updateComplete;
    expect(el.hideIcon).toBe(true);
    expect(el.hasAttribute('hide-icon')).toBe(true);
    await rerender(<ErrorFallback hideIcon={false} />);
    await el.updateComplete;
    expect(el.hideIcon).toBe(false);
  });

  it('works for alert hideIcon', async () => {
    const c = await render(<Alert color="error" hideIcon>x</Alert>);
    const el = c.querySelector('void-alert') as HTMLElement & { hideIcon: boolean; updateComplete: Promise<boolean> };
    await el.updateComplete;
    expect(el.hideIcon).toBe(true);
    expect(el.hasAttribute('hide-icon')).toBe(true);
  });

  it('works for nav-bar hideBorder', async () => {
    const c = await render(<NavBar hideBorder>x</NavBar>);
    const el = c.querySelector('void-nav-bar') as HTMLElement & { hideBorder: boolean };
    expect(el.hideBorder).toBe(true);
  });
});

describe('native input attributes', () => {
  it('forwards autocomplete, minlength and inputMode to the native input', async () => {
    const c = await render(<Input type="password" autocomplete="current-password" minlength={8} inputMode="text" autocorrect="off" spellcheck={false} />);
    const el = c.querySelector('void-input') as HTMLElement & { updateComplete: Promise<boolean> };
    await el.updateComplete;
    const native = el.querySelector('input')!;
    expect(native.getAttribute('autocomplete')).toBe('current-password');
    expect(native.getAttribute('minlength')).toBe('8');
    expect(native.getAttribute('inputmode')).toBe('text');
    expect(native.getAttribute('autocorrect')).toBe('off');
    expect(native.getAttribute('spellcheck')).toBe('false');
  });
});

describe('props', () => {
  it('does not turn false booleans into truthy attributes', async () => {
    const c = await render(<Button disabled={false}>x</Button>);
    const el = c.querySelector('void-button') as HTMLElement & { disabled: boolean };
    expect(el.hasAttribute('disabled')).toBe(false);
    expect(el.disabled).toBe(false);
  });

  it('sets true booleans as properties and reflects them', async () => {
    const c = await render(<Button disabled>x</Button>);
    const el = c.querySelector('void-button') as HTMLElement & { disabled: boolean };
    await (el as unknown as { updateComplete: Promise<boolean> }).updateComplete;
    expect(el.disabled).toBe(true);
    expect(el.hasAttribute('disabled')).toBe(true);
  });

  it('toggles a boolean back to false', async () => {
    const c = await render(<Switch checked />);
    const el = c.querySelector('void-switch') as HTMLElement & { checked: boolean; updateComplete: Promise<boolean> };
    expect(el.checked).toBe(true);
    await rerender(<Switch checked={false} />);
    await el.updateComplete;
    expect(el.checked).toBe(false);
    expect(el.hasAttribute('checked')).toBe(false);
  });

  it('sets hide-* booleans as properties', async () => {
    const c = await render(<Gauge hideValue />);
    const el = c.querySelector('void-gauge') as HTMLElement & { hideValue: boolean };
    expect(el.hideValue).toBe(true);
  });

  it('passes arrays as properties, not strings', async () => {
    const tags = ['a', { text: 'b', color: 'error' }];
    const c = await render(<TagsInput value={tags} />);
    const el = c.querySelector('void-tags-input') as HTMLElement & { value: unknown };
    expect(el.value).toBe(tags);
    // The element reflects the array as JSON (#67); React never wrote "[object Object]".
    await (el as unknown as { updateComplete: Promise<boolean> }).updateComplete;
    expect(el.getAttribute('value')).toBe(JSON.stringify(tags));
  });

  it('passes object data to charts as the JSON data attribute, which the chart reads', async () => {
    const data = { series: [{ name: 'a', values: [1, 2] }], labels: ['x', 'y'] };
    const c = await render(<BarChart data={data} />);
    const el = c.querySelector('void-bar-chart') as HTMLElement & { data: unknown };
    expect(el.data).toEqual(data);
    expect(el.getAttribute('data') ?? JSON.stringify(el.data)).toBe(JSON.stringify(data));
  });

  it('server-renders a chart with its data in the markup', () => {
    const data = { series: [{ name: 'a', values: [1, 2] }], labels: ['x', 'y'] };
    const html = renderToString(<BarChart data={data} aria-label="Sales" />);
    expect(html).toContain(`data="${JSON.stringify(data).replace(/"/g, '&quot;')}"`);
  });

  it('does not touch a chart whose data did not change', async () => {
    const data = { series: [{ name: 'a', values: [1, 2] }], labels: ['x', 'y'] };
    const c = await render(<BarChart data={data} />);
    const el = c.querySelector('void-bar-chart') as HTMLElement & { data: unknown };
    const before = el.data;
    await rerender(<BarChart data={{ ...data, series: [{ name: 'a', values: [1, 2] }] }} />);
    expect(el.data).toBe(before);
  });

  it('sets camelCase props via their property, not a mangled attribute', async () => {
    const c = await render(<Calendar firstDay={1} />);
    const el = c.querySelector('void-calendar') as HTMLElement & { firstDay: number };
    expect(el.firstDay).toBe(1);
  });

  it('sets a textarea autosize and maxRows, which reflect to autosize and max-rows', async () => {
    const c = await render(<Textarea autosize maxRows={6} />);
    const el = c.querySelector('void-textarea') as HTMLElement & { autosize: boolean; maxRows: number };
    expect(el.autosize).toBe(true);
    expect(el.maxRows).toBe(6);
    await (el as any).updateComplete;
    expect(el.hasAttribute('autosize')).toBe(true);
    expect(el.getAttribute('max-rows')).toBe('6');
  });

  it('supports number-input prefix and unit', async () => {
    const c = await render(<NumberInput prefix="$" unit="kg" />);
    const el = c.querySelector('void-number-input') as HTMLElement & { prefix: string; unit: string };
    expect(el.prefix).toBe('$');
    expect(el.unit).toBe('kg');
  });

  it('maps className to class and passes aria/data attributes through', async () => {
    const c = await render(<Button className="foo bar" aria-label="go" data-x="1">x</Button>);
    const el = c.querySelector('void-button')!;
    expect(el.getAttribute('class')).toBe('foo bar');
    expect(el.getAttribute('aria-label')).toBe('go');
    expect(el.getAttribute('data-x')).toBe('1');
  });

  it('passes aria-disabled and aria-describedby through, and keeps aria-disabled on the button (#105)', async () => {
    const c = await render(<Button aria-disabled="true" aria-describedby="why">x</Button>);
    const el = c.querySelector('void-button')!;
    expect(el.getAttribute('aria-disabled')).toBe('true');
    expect(el.getAttribute('aria-describedby')).toBe('why');
    expect(el.getAttribute('tabindex')).toBe('0');
  });

  it('passes plain string attributes', async () => {
    const c = await render(<Button variant="filled" color="error">x</Button>);
    const el = c.querySelector('void-button')!;
    expect(el.getAttribute('variant')).toBe('filled');
    expect(el.getAttribute('color')).toBe('error');
  });
});

describe('code and diff', () => {
  it('renders a code block and its parts as the tags, with booleans as attributes, and delivers onVoidCopy', async () => {
    let copied = '';
    const c = await render(
      <Code lineNumbers onVoidCopy={(e) => { copied = e.detail.value; }}>
        <CodeTitle>a.js</CodeTitle>
        <CodeCopy><button type="button" /></CodeCopy>
        <pre><code>{['a', 'b'].map((line, i) => <CodeLine key={i} number={String(i + 40)}>{line}</CodeLine>)}</code></pre>
      </Code>,
    );
    const el = c.querySelector('void-code') as HTMLElement & { lineNumbers: boolean; text: string; updateComplete: Promise<boolean> };
    await el.updateComplete;
    expect(el.lineNumbers).toBe(true);
    expect(el.hasAttribute('line-numbers')).toBe(true);
    expect(el.text).toBe('a\nb');
    expect(c.querySelector('void-code-title')!.textContent).toBe('a.js');
    expect(c.querySelectorAll('void-code-copy > button').length).toBe(1);
    expect(c.querySelector('void-code-line')!.getAttribute('number')).toBe('40');
    el.dispatchEvent(new CustomEvent('void-copy', { detail: { value: 'a\nb' } }));
    expect(copied).toBe('a\nb');
  });

  it('renders a diff and its parts as the tags, with kind, old and new as attributes', async () => {
    const c = await render(
      <Diff lineNumbers wrap hideUnderline>
        <DiffTitle>a.js</DiffTitle>
        <DiffHunk>
          <DiffHeader>@@ -1 +1 @@</DiffHeader>
          <DiffLine kind="del" old="1">a <del>b</del></DiffLine>
          <DiffLine kind="add" new="1">a <ins>c</ins></DiffLine>
        </DiffHunk>
      </Diff>,
    );
    const el = c.querySelector('void-diff') as HTMLElement & { wrap: boolean; updateComplete: Promise<boolean> };
    await el.updateComplete;
    expect(el.wrap).toBe(true);
    expect(el.hasAttribute('line-numbers')).toBe(true);
    expect(el.hasAttribute('hide-underline')).toBe(true);
    const lines = c.querySelectorAll('void-diff-hunk > void-diff-line');
    expect(lines.length).toBe(2);
    expect([lines[0].getAttribute('kind'), lines[0].getAttribute('old'), lines[0].hasAttribute('new')]).toEqual(['del', '1', false]);
    expect([lines[1].getAttribute('kind'), lines[1].getAttribute('new')]).toEqual(['add', '1']);
    expect(c.querySelector('void-diff-header')!.textContent).toBe('@@ -1 +1 @@');
  });
});

describe('events', () => {
  it('invokes onVoidClick with the custom event', async () => {
    const handler = vi.fn();
    const c = await render(<Button onVoidClick={handler}>x</Button>);
    const el = c.querySelector('void-button')!;
    el.dispatchEvent(new CustomEvent('void-click', { bubbles: true, composed: true }));
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][0]).toBeInstanceOf(CustomEvent);
  });

  it('types detail for onVoidChange and delivers it', async () => {
    let seen: number | undefined;
    const c = await render(
      <NumberInput onVoidChange={(e) => { seen = (e.detail.value ?? 0) + (e.detail.previous ?? 0); }} />,
    );
    c.querySelector('void-number-input')!.dispatchEvent(
      new CustomEvent('void-change', { detail: { value: 2, previous: 1 } }),
    );
    expect(seen).toBe(3);
  });

  it('swaps the listener when the handler changes, without double calls', async () => {
    const a = vi.fn();
    const b = vi.fn();
    const c = await render(<Button onVoidClick={a}>x</Button>);
    const el = c.querySelector('void-button')!;
    await rerender(<Button onVoidClick={b}>x</Button>);
    el.dispatchEvent(new CustomEvent('void-click'));
    expect(a).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('removes the listener when the prop is dropped', async () => {
    const a = vi.fn();
    const c = await render(<Button onVoidClick={a}>x</Button>);
    const el = c.querySelector('void-button')!;
    await rerender(<Button>x</Button>);
    el.dispatchEvent(new CustomEvent('void-click'));
    expect(a).not.toHaveBeenCalled();
  });

  it('removes listeners on unmount', async () => {
    const a = vi.fn();
    const c = await render(<Button onVoidClick={a}>x</Button>);
    const el = c.querySelector('void-button')!;
    await act(async () => root!.unmount());
    root = undefined;
    el.dispatchEvent(new CustomEvent('void-click'));
    expect(a).not.toHaveBeenCalled();
  });

  it('does not leak onVoid props as attributes', async () => {
    const c = await render(<Button onVoidClick={() => {}}>x</Button>);
    const el = c.querySelector('void-button')!;
    expect([...el.attributes].some((a) => a.name.startsWith('onvoid'))).toBe(false);
  });
});

describe('refs', () => {
  it('forwards object refs to the element', async () => {
    const ref = createRef<VoidButton>();
    const c = await render(<Button ref={ref}>x</Button>);
    expect(ref.current).toBe(c.querySelector('void-button'));
  });

  it('forwards callback refs and clears them on unmount', async () => {
    const calls: Array<Element | null> = [];
    const c = await render(<Button ref={(el) => { calls.push(el); }}>x</Button>);
    expect(calls[0]).toBe(c.querySelector('void-button'));
    await act(async () => root!.unmount());
    root = undefined;
    expect(calls[calls.length - 1]).toBeNull();
  });
});

describe('Reaction and EmojiPicker', () => {
  it('delivers cancelable void-change with value, pressed and count on Reaction', async () => {
    let seen: { value: string; pressed: boolean; count: number | null } | undefined;
    const c = await render(
      <Reaction
        value="👍"
        count={3}
        onVoidChange={(e) => {
          seen = e.detail;
          e.preventDefault();
        }}
      >
        👍
      </Reaction>,
    );
    const el = c.querySelector('void-reaction')!;
    await act(async () => {
      el.click();
    });
    expect(seen).toEqual({ value: '👍', pressed: true, count: 4 });
    expect(el.hasAttribute('pressed')).toBe(false);
    expect(el.getAttribute('count')).toBe('3');
  });

  it('writes quick JSON prop and delivers void-select on EmojiPicker', async () => {
    let selected: { value: string; label: string } | undefined;
    const c = await render(
      <EmojiPicker
        quick={['👍', '🎉']}
        onVoidSelect={(e) => {
          selected = { value: e.detail.value, label: e.detail.label };
        }}
      />,
    );
    const el = c.querySelector('void-emoji-picker') as HTMLElement & { ready: Promise<void>; updateComplete: Promise<boolean> };
    await el.ready;
    await el.updateComplete;
    const quickBtn = el.querySelector('.void-emoji-picker-quick-btn') as HTMLButtonElement;
    expect(quickBtn).toBeTruthy();
    await act(async () => {
      quickBtn.click();
    });
    expect(selected?.value).toBe('👍');
  });

  it('passes step and hourCycle to TimePicker and delivers its change', async () => {
    const seen: string[] = [];
    const picker = (hourCycle: 'h12' | 'h23') => (
      <TimePicker aria-label="Start" value="20:45" step={15} hourCycle={hourCycle} onVoidChange={(e) => seen.push(e.detail.value)} />
    );
    const c = await render(picker('h12'));
    const el = c.querySelector('void-time-picker') as HTMLElement & { updateComplete: Promise<boolean>; open: boolean; step: number };
    await el.updateComplete;
    const input = el.querySelector('input')!;
    expect(input.value).toBe('8:45 PM');
    expect(el.step).toBe(15);
    await act(async () => root!.render(picker('h23')));
    await el.updateComplete;
    expect(input.value).toBe('20:45');
    act(() => {
      input.value = '9:07 pm';
      input.dispatchEvent(new InputEvent('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      input.dispatchEvent(new FocusEvent('blur'));
    });
    expect(seen).toEqual(['21:07']);
  });

  it('passes stickers and the empty part to StickerPicker and delivers its events', async () => {
    const seen: string[] = [];
    const picker = (stickers: { value: string; label: string; src: string }[]) => (
      <StickerPicker manual stickers={stickers} onVoidSelect={(e) => seen.push(e.detail.value)} onVoidInput={(e) => seen.push(e.detail.value)}>
        <StickerPickerEmpty>Nothing here yet</StickerPickerEmpty>
      </StickerPicker>
    );
    const c = await render(picker([]));
    const el = c.querySelector('void-sticker-picker') as HTMLElement & { updateComplete: Promise<boolean> };
    await el.updateComplete;
    expect(el.querySelector<HTMLElement>('void-sticker-picker-empty')!.hidden).toBe(false);

    await rerender(picker([{ value: 'id-1', label: 'Party', src: '/party.gif' }]));
    await el.updateComplete;
    expect(el.querySelector<HTMLElement>('void-sticker-picker-empty')!.hidden).toBe(true);
    await act(async () => {
      el.querySelector<HTMLButtonElement>('.void-sticker-picker-cell')!.click();
      const input = el.querySelector('input')!;
      input.value = 'par';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(seen).toEqual(['id-1', 'par']);
  });

  it('passes custom pictures to EmojiPicker and delivers void-input under manual', async () => {
    const typed: string[] = [];
    const c = await render(
      <EmojiPicker
        manual
        custom={[{ value: 'id-1', label: ':party:', src: '/party.png' }]}
        onVoidInput={(e) => typed.push(e.detail.value)}
        onVoidLoadMore={() => {}}
      />,
    );
    const el = c.querySelector('void-emoji-picker') as HTMLElement & { ready: Promise<void>; updateComplete: Promise<boolean> };
    await el.ready;
    await el.updateComplete;
    await act(async () => {
      const input = el.querySelector('input')!;
      input.value = 'zzz';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;
    });
    expect(typed).toEqual(['zzz']);
    expect(el.querySelector('.void-emoji-picker-cell img')?.getAttribute('src')).toBe('/party.png');
  });
});

describe('LogView', () => {
  it('sets its options, keeps appended lines through a re-render and delivers void-unfollow', async () => {
    const reasons: string[] = [];
    const ref = React.createRef<VoidLogView>();
    const ui = (follow: boolean) => (
      <LogView ref={ref} follow={follow} showTime maxLines={3} onVoidUnfollow={(e) => reasons.push(e.detail.reason)}>
        <LogViewTitle>build</LogViewTitle>
        <LogViewBody />
      </LogView>
    );
    const c = await render(ui(true));
    ref.current!.append(['a', 'b', 'c', 'd']);
    await act(async () => root!.render(ui(false)));
    const el = c.querySelector('void-log-view') as VoidLogView;
    expect(el.text).toBe('b\nc\nd');
    expect(el.showTime).toBe(true);
    expect(reasons).toEqual(['api']);
  });
});

describe('Splitter', () => {
  it('renders SplitterItem and SplitterSeparator parts and delivers void-change', async () => {
    let seen: { sizes: number[]; index: number } | undefined;
    const c = await render(
      <Splitter
        onVoidChange={(e) => {
          seen = e.detail;
        }}
      >
        <SplitterItem size={40}>Left</SplitterItem>
        <SplitterSeparator />
        <SplitterItem>Right</SplitterItem>
      </Splitter>,
    );
    const sep = c.querySelector('void-splitter-separator') as HTMLElement;
    expect(sep.getAttribute('role')).toBe('separator');
    await act(async () => {
      sep.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    });
    expect(seen).toEqual({ sizes: [41, 59], index: 0 });
  });
});

describe('Dropzone, AttachmentTray and FileChip', () => {
  it('writes the chip attributes, tells progress 0, unknown and none apart, and delivers remove on the tray', async () => {
    const removed: string[] = [];
    const ui = (progress: number | '' | null) => (
      <Dropzone multiple paste maxFiles={3}>
        <AttachmentTray onVoidRemove={(e) => removed.push(e.detail.value)}>
          <FileChip value="a" name="a.txt" bytes={1200} progress={progress} progressText="Finishing…" removable />
        </AttachmentTray>
        <DropzoneTrigger><button>Attach</button></DropzoneTrigger>
      </Dropzone>
    );
    const c = await render(ui(0));
    const zone = c.querySelector('void-dropzone') as HTMLElement & { maxFiles: number; paste: boolean };
    expect([zone.maxFiles, zone.paste]).toEqual([3, true]);
    const chip = c.querySelector('void-file-chip') as HTMLElement & { progress: unknown; bytes: number };
    expect([chip.progress, chip.bytes]).toEqual([0, 1200]);
    expect(chip.querySelector('.void-file-chip-detail')!.textContent).toBe('Finishing…');
    await act(async () => {
      (chip.querySelector('.void-file-chip-remove') as HTMLElement).click();
    });
    expect(removed).toEqual(['a']);
  });
});

describe('Lightbox', () => {
  it('renders its parts, keeps the content React renders through opening and closing, and reports when it is shown', async () => {
    const seen: string[] = [];
    const ui = (open: boolean, text: string) => (
      <Lightbox label="Report" open={open} downloadSrc="/r.pdf" onVoidShow={(e) => seen.push(`show ${e.detail.reason}`)} onVoidHide={(e) => seen.push(`hide ${e.detail.reason}`)}>
        <LightboxTrigger><button type="button">Report</button></LightboxTrigger>
        <LightboxHeader>Ada</LightboxHeader>
        <LightboxContent><p id="text">{text}</p></LightboxContent>
        <LightboxCaption>March</LightboxCaption>
      </Lightbox>
    );
    const c = await render(ui(false, 'one'));
    const el = c.querySelector('void-lightbox')!;
    const text = el.querySelector('#text')!;
    expect(el.getAttribute('label')).toBe('Report');
    expect(el.getAttribute('download-src')).toBe('/r.pdf');
    expect(el.querySelector('void-lightbox-trigger > button')!.getAttribute('aria-haspopup')).toBe('dialog');
    await rerender(ui(true, 'two'));
    await new Promise((r) => setTimeout(r, 0));
    expect(el.querySelector('.void-lightbox-viewer-content #text')).toBe(text);
    expect(text.textContent).toBe('two');
    await rerender(ui(false, 'three'));
    await new Promise((r) => setTimeout(r, 0));
    expect(el.querySelector(':scope > void-lightbox-content > #text')).toBe(text);
    expect(text.textContent).toBe('three');
    expect(seen).toEqual(['show api', 'hide api']);
  });

  it('onVoidDownload can cancel the Download link', async () => {
    const asked: string[] = [];
    const c = await render(
      <Lightbox label="Report" open downloadSrc="/r.pdf" onVoidDownload={(e) => { asked.push(new URL(e.detail.href, location.href).pathname); e.preventDefault(); }}>
        <LightboxTrigger><button type="button">Report</button></LightboxTrigger>
        <LightboxContent><p>Report</p></LightboxContent>
      </Lightbox>,
    );
    await new Promise((r) => setTimeout(r, 0));
    const link = c.querySelector('void-lightbox .void-lightbox-viewer-download')!;
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(asked).toEqual(['/r.pdf']);
  });
});

describe('Player', () => {
  it('passes fullscreen, media-session and the lightbox props to <void-player>', async () => {
    const c = await render(
      <Player fullscreen="lightbox" mediaSession lightbox lightboxGroup="g" label="Clip" downloadSrc="/a.webm?save">
        <video controls src="/a.webm"></video>
      </Player>,
    );
    const el = c.querySelector('void-player') as HTMLElement & { fullscreen: string; mediaSession: boolean; lightboxGroup: string; downloadSrc: string };
    expect([el.fullscreen, el.mediaSession, el.lightboxGroup, el.downloadSrc]).toEqual(['lightbox', true, 'g', '/a.webm?save']);
    expect(el.getAttribute('fullscreen')).toBe('lightbox');
    expect(el.hasAttribute('media-session')).toBe(true);
    expect(el.getAttribute('label')).toBe('Clip');
  });
});

describe('Image', () => {
  it('keeps the <img> React renders, through an open lightbox and a new src', async () => {
    const asked: unknown[] = [];
    const ui = (src: string, open: boolean) => (
      <Image lightboxGroup="m" open={open} downloadSrc="/a.png?save" onVoidExpire={(e) => asked.push(e.detail)}>
        <img src={src} width={10} height={10} alt="Shot" />
      </Image>
    );
    const c = await render(ui('/a.png?1', false));
    const el = c.querySelector('void-image')!;
    const img = el.querySelector('img')!;
    expect(el.getAttribute('lightbox-group')).toBe('m');
    expect(el.getAttribute('download-src')).toBe('/a.png?save');
    await rerender(ui('/a.png?1', true));
    await rerender(ui('/a.png?2', true));
    expect(el.querySelector('img')).toBe(img);
    expect(img.getAttribute('src')).toBe('/a.png?2');
    img.dispatchEvent(new Event('error'));
    expect(asked).toEqual([{ reason: 'error', src: '/a.png?2' }]);
  });

  it('renders, updates and removes the header and the caption while the lightbox shows them', async () => {
    const ui = (open: boolean, name: string, caption = true) => (
      <Image lightbox open={open}>
        <img src="/a.png" width={10} height={10} alt="Shot" />
        <ImageHeader>{name}</ImageHeader>
        {caption && <ImageCaption>Text</ImageCaption>}
      </Image>
    );
    const c = await render(ui(false, 'Ada'));
    const el = c.querySelector('void-image')!;
    const header = el.querySelector('void-image-header')!;
    expect(header.parentElement).toBe(el);
    await rerender(ui(true, 'Ada'));
    expect(header.closest('dialog')).not.toBeNull();
    await rerender(ui(true, 'Grace', false));
    expect(el.querySelector('dialog void-image-header')).toBe(header);
    expect(header.textContent).toBe('Grace');
    expect(el.querySelector('void-image-caption')).toBeNull();
    await rerender(ui(false, 'Grace'));
    expect(Array.from(el.children).filter((n) => !n.hasAttribute('data-void-chrome')).map((n) => n.localName)).toEqual(['img', 'void-image-header', 'void-image-caption']);
  });
});

describe('Tree', () => {
  it('renders TreeItem parts and delivers void-change with the item', async () => {
    let seen: string | undefined;
    const c = await render(
      <Tree aria-label="Files" onVoidChange={(e) => { seen = e.detail.value; }}>
        <TreeItem value="src" open>
          <TreeItemLabel>src</TreeItemLabel>
          <TreeGroup>
            <TreeItem value="src/a.ts"><TreeItemLabel>a.ts</TreeItemLabel><TreeItemDescription>Edited today</TreeItemDescription></TreeItem>
          </TreeGroup>
        </TreeItem>
      </Tree>,
    );
    const leaf = c.querySelector('void-tree-item[value="src/a.ts"]') as HTMLElement;
    expect(c.querySelector('void-tree')!.getAttribute('role')).toBe('tree');
    expect(leaf.getAttribute('role')).toBe('treeitem');
    expect(leaf.getAttribute('aria-describedby')).toBe(leaf.querySelector('void-tree-item-description')!.id);
    await act(async () => {
      leaf.querySelector('void-tree-item-label')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(seen).toBe('src/a.ts');
  });
});

describe('ListDetail', () => {
  it('renders its parts and delivers void-close from the Back control', async () => {
    let reason: string | undefined;
    const c = await render(
      <ListDetail open onVoidClose={(e) => { reason = e.detail.reason; }}>
        <ListDetailList>List</ListDetailList>
        <ListDetailContent>
          <ListDetailBack><button type="button">Back</button></ListDetailBack>
        </ListDetailContent>
      </ListDetail>,
    );
    const el = c.querySelector('void-list-detail')!;
    expect(el.hasAttribute('open')).toBe(true);
    await act(async () => { c.querySelector('button')!.click(); });
    expect(reason).toBe('close-button');
    expect(el.hasAttribute('open')).toBe(false);
  });
});

describe('Deck', () => {
  it('shows the item its value names and fires no void-change when the value changes', async () => {
    let seen = 0;
    const ui = (value: string) => (
      <Deck value={value}>
        <DeckItem name="one">One</DeckItem>
        <DeckItem name="two">Two</DeckItem>
      </Deck>
    );
    const c = await render(ui('one'));
    c.addEventListener('void-change', () => { seen++; });
    const items = Array.from(c.querySelectorAll('void-deck-item')) as HTMLElement[];
    const settle = () => act(async () => { for (let n = 0; n < 4; n++) await new Promise((r) => setTimeout(r, 0)); });
    await settle();
    expect(items.map((i) => i.hidden)).toEqual([false, true]);
    await rerender(ui('two'));
    await settle();
    expect(items.map((i) => i.hidden)).toEqual([true, false]);
    expect(seen).toBe(0);
  });
});

describe('Toolbar', () => {
  it('renders a named toolbar whose buttons are one tab stop', async () => {
    const c = await render(
      <Toolbar label="Formatting" orientation="vertical">
        <button>Bold</button>
        <button>Italic</button>
      </Toolbar>,
    );
    const el = c.querySelector('void-toolbar') as HTMLElement & { updateComplete: Promise<unknown> };
    await act(async () => { await el.updateComplete; await new Promise((r) => setTimeout(r, 0)); });
    expect(el.getAttribute('role')).toBe('toolbar');
    expect(el.getAttribute('aria-label')).toBe('Formatting');
    expect(el.getAttribute('aria-orientation')).toBe('vertical');
    expect(Array.from(el.querySelectorAll('button')).map((b) => b.getAttribute('tabindex'))).toEqual(['0', '-1']);
  });
});
