/**
 * Every element that has key actions, and its default bindings. Components read their own map from here; the
 * build (`cem/keys.js`) reads this module through `dist/keymaps.js` to write the manifest, the docs tables and
 * `voidable ref`, so the maps are written once. Not part of the public API.
 */
import type { KeyMap } from '../keys.js';
import { activateKeys, pressKeys } from './activation.js';
import { carouselKeys } from './carousel.js';
import { chartKeys } from './chart.js';
import { choiceKeys, radioKeys, toggleGroupKeys } from './choice.js';
import { diffKeys } from './diff.js';
import { composeInputKeys, editableKeys, numberInputKeys, pinInputKeys, tagsInputKeys } from './fields.js';
import { imageKeys } from './image.js';
import { lightboxKeys } from './lightbox.js';
import { listKeys } from './list.js';
import { logViewKeys } from './log-view.js';
import { dropdownMenuKeys, menuKeys } from './menu.js';
import { navMenuKeys } from './nav-menu.js';
import { overlayKeys } from './overlay.js';
import { playerKeys } from './player.js';
import { calendarKeys, comboboxKeys, datePickerKeys, emojiPickerKeys, multiselectKeys, stickerPickerKeys, timePickerKeys } from './pickers.js';
import { sidebarKeys } from './sidebar.js';
import { splitterKeys } from './splitter.js';
import { tableKeys } from './table.js';
import { tabsKeys } from './tabs.js';
import { toolbarKeys } from './toolbar.js';
import { treeKeys } from './tree.js';

export const keyMaps: Record<string, KeyMap> = {
  'void-accordion-item': activateKeys,
  'void-button': activateKeys,
  'void-calendar': calendarKeys,
  'void-carousel': carouselKeys,
  'void-carousel-next': activateKeys,
  'void-carousel-previous': activateKeys,
  'void-checkbox': pressKeys,
  'void-collapsible': activateKeys,
  'void-combobox': comboboxKeys,
  'void-compose-input': composeInputKeys,
  'void-date-picker': datePickerKeys,
  'void-dialog': overlayKeys,
  'void-diff': diffKeys,
  'void-drawer': overlayKeys,
  'void-dropdown-menu': dropdownMenuKeys,
  'void-dropdown-menu-item': activateKeys,
  'void-editable': editableKeys,
  'void-emoji-picker': emojiPickerKeys,
  'void-file-chip': overlayKeys,
  'void-tag': overlayKeys,
  'void-file-upload': activateKeys,
  'void-hamburger': activateKeys,
  'void-hover-card': overlayKeys,
  'void-image': imageKeys,
  'void-lightbox': lightboxKeys,
  'void-line-chart': chartKeys,
  'void-bar-chart': chartKeys,
  'void-donut-chart': chartKeys,
  'void-list': listKeys,
  'void-list-item': activateKeys,
  'void-log-view': logViewKeys,
  'void-menu': menuKeys,
  'void-menu-item': activateKeys,
  'void-multiselect': multiselectKeys,
  'void-nav-menu': navMenuKeys,
  'void-number-input': numberInputKeys,
  'void-pin-input': pinInputKeys,
  'void-player': playerKeys,
  'void-popover': overlayKeys,
  'void-radio': radioKeys,
  'void-reaction': activateKeys,
  'void-segmented-control': choiceKeys,
  'void-segmented-control-item': pressKeys,
  'void-sidebar': sidebarKeys,
  'void-splitter': splitterKeys,
  'void-sticker-picker': stickerPickerKeys,
  'void-switch': activateKeys,
  'void-table': tableKeys,
  'void-tabs': tabsKeys,
  'void-tags-input': tagsInputKeys,
  'void-time-picker': timePickerKeys,
  'void-toggle': activateKeys,
  'void-toggle-group': toggleGroupKeys,
  'void-toolbar': toolbarKeys,
  'void-tooltip': overlayKeys,
  'void-tree': treeKeys,
};
