// SPDX-License-Identifier: MIT
//
// The Custom Elements Everywhere components on void-* tags, in Angular
// (templates compiled in the browser, zoneless). Angular cannot check custom
// element bindings, so there are no typings to use here.
import '@angular/compiler';
import '@voidable/ui';
import { Component, CUSTOM_ELEMENTS_SCHEMA, provideZonelessChangeDetection, signal, ViewChild, type AfterViewInit, type ElementRef } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { arr, bool, camel, num, obj, str, type View } from '../data';

let view: View;

@Component({
  selector: '#app',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    @switch (view) {
      @case ('no-children') { <void-divider id="wc"></void-divider> }
      @case ('children') {
        <void-dialog id="wc"><void-dialog-title>Title</void-dialog-title></void-dialog>
        <void-switch id="light">Label</void-switch>
      }
      @case ('rerender') {
        <button id="bump" (click)="count.set(count() + 1)">bump</button>
        <void-dialog id="wc"><void-dialog-title>{{ count() }}</void-dialog-title></void-dialog>
        <void-switch id="light">{{ count() }}</void-switch>
      }
      @case ('views') {
        <button id="toggle" (click)="show.set(!show())">toggle</button>
        @if (show()) {
          <void-dialog id="wc"><void-dialog-title>Title</void-dialog-title></void-dialog>
          <void-switch id="light">Label</void-switch>
        } @else {
          <div id="dummy">Dummy view</div>
        }
      }
      @case ('properties') {
        <void-switch id="bool" [checked]="data.bool">Switch</void-switch>
        <void-progress id="num" aria-label="Progress" [value]="data.num"></void-progress>
        <void-input id="str" aria-label="Input" [value]="data.str"></void-input>
        <void-tags-input id="arr" aria-label="Tags" [value]="data.arr"></void-tags-input>
        <void-bar-chart id="obj" aria-label="Chart" [data]="data.obj"></void-bar-chart>
        <void-textarea id="camel" aria-label="Text" [maxRows]="data.camel"></void-textarea>
      }
      @case ('imperative') {
        <div id="handled">{{ handled() }}</div>
        <void-button id="wc" #button>Go</void-button>
      }
      @case ('declarative') {
        <div id="lowercase">{{ lowercase() }}</div>
        <div id="kebab">{{ kebab() }}</div>
        <div id="camel">{{ camel() }}</div>
        <div id="caps">{{ caps() }}</div>
        <div id="pascal">{{ pascal() }}</div>
        <void-button
          id="wc"
          (lowercaseevent)="lowercase.set(true)"
          (void-click)="kebab.set(true)"
          (camelEvent)="camel.set(true)"
          (CAPSevent)="caps.set(true)"
          (PascalEvent)="pascal.set(true)"
        >Go</void-button>
      }
    }
  `,
})
class App implements AfterViewInit {
  readonly view = view;
  readonly data = { bool, num, str, arr, obj, camel };
  readonly count = signal(1);
  readonly show = signal(true);
  readonly handled = signal(false);
  readonly lowercase = signal(false);
  readonly kebab = signal(false);
  readonly camel = signal(false);
  readonly caps = signal(false);
  readonly pascal = signal(false);
  // The decorator: signal queries need the ahead-of-time compiler.
  @ViewChild('button') button?: ElementRef<HTMLElement>;

  ngAfterViewInit(): void {
    this.button?.nativeElement.addEventListener('void-click', () => this.handled.set(true));
  }
}

window.mountView = (v) => {
  view = v;
  void bootstrapApplication(App, { providers: [provideZonelessChangeDetection()] });
};
