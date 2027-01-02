package cli

import (
	"bytes"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	checkcmd "github.com/VoidableUI/Voidable/tools/voidable/cmd/check"
)

func run(t *testing.T, args ...string) (string, error) {
	t.Helper()
	cmd := NewRootCmd()
	var out bytes.Buffer
	cmd.SetOut(&out)
	cmd.SetErr(&out)
	cmd.SetArgs(args)
	err := cmd.Execute()
	return out.String(), err
}

// TestCheckFixtures runs the real binary wiring over one fixture per
// dialect, each seeded with mistakes agents make.
func TestCheckFixtures(t *testing.T) {
	tests := []struct {
		file string
		want []string
		not  []string
	}{
		{"page.html.erb", []string{
			`page.html.erb:2:16: [invalid-value] color="primary" is not valid on <void-button>; allowed: default|error|warning|caution|success|info|notice`,
			`page.html.erb:3:15: [unknown-attribute] unknown attribute label on <void-input>; wrap the control in <void-field label="...">`,
			`page.html.erb:4:35: [unknown-attribute] unknown attribute cheked on <void-switch> (did you mean checked?)`,
			`page.html.erb:3:3: [missing-name] <void-input> has no accessible name`,
			`page.html.erb:5:16: [boolean-false] disabled="false"`,
		}, []string{"name", "checked"}},
		{"live.html.heex", []string{
			`live.html.heex:1:38: [unknown-attribute] unknown attribute collapsedwidth on <void-sidebar> (did you mean collapsed-width?)`,
			`live.html.heex:2:16: [unknown-attribute] unknown attribute showvalue on <void-slider> (did you mean show-value?)`,
			`live.html.heex:2:3: [missing-name] <void-slider> has no accessible name`,
			`live.html.heex:3:3: [missing-name] <void-select> has no accessible name`,
			`live.html.heex:3:3: [missing-part] <void-select> has no native <select> inside, which it needs; write a native <select>`,
			`live.html.heex:3:16: [unknown-attribute] unknown attribute name on <void-select>; put name on the native <select> inside`,
			`live.html.heex:4:5: [invalid-parent] <void-option> is not valid inside <void-select>; it belongs in <void-combobox-content>, <void-multiselect-content>`,
		}, []string{"self-closing", "phx-hook", ":if"}},
		{"form.blade.php", []string{
			`form.blade.php:3:5: [legacy-markup] <void-select> no longer takes options directly; write a native <select>`,
			`form.blade.php:3:81: [invalid-value] size="huge"`,
			`form.blade.php:7:5: [unknown-element] unknown element <void-buton> (did you mean <void-button>?)`,
		}, []string{"heading", "x-void-on", "open", "closable", "boolean-false"}},
		{"App.tsx", []string{
			`App.tsx:4:59: [legacy-markup] <void-sidebar> no longer dispatches void-toggle (removed in 0.8); listen for void-collapse and void-expand`,
			`App.tsx:5:22: [invalid-value] variant="primary" is not valid on <void-button>; allowed: outline|filled|inverse|ghost`,
			`App.tsx:5:42: [unknown-event] <void-button> does not dispatch void-change; it dispatches void-click`,
			`App.tsx:7:7: [missing-name] <void-input> has no accessible name`,
		}, []string{"collapsedWidth", "collapsed-width", "className", "self-closing", "placeholder"}},
		{"Explorer.tsx", []string{
			`Explorer.tsx:14:11: [invalid-parent] <void-tree-item> is not valid inside <void-splitter-item>; it belongs in <void-tree>, <void-tree-group>`,
			`Explorer.tsx:15:11: [missing-name] <void-tree> has no accessible name`,
			`Explorer.tsx:21:24: [invalid-value] variant="primary" is not valid on <void-button>; allowed: outline|filled|inverse|ghost`,
			`Explorer.tsx:21:73: [unknown-attribute] unknown attribute innerHtml on <void-button>`,
		}, []string{"innerHTML", "ref", "onClick", "click", "invalid-parent] <void-splitter-item"}},
		{"index.astro", []string{
			`index.astro:5:21: [legacy-markup] <void-tab-panel> no longer exists; write the tabs as <void-tabs-list>`,
			`index.astro:7:13: [invalid-value] color="primary" is not valid on <void-badge>`,
			`index.astro:8:1: [missing-name] <void-input> has no accessible name`,
		}, []string{"client:load", "size", "missing-part"}},
		{"alert-close.html", []string{
			`alert-close.html:1:1: [missing-part] <void-alert> has no <void-alert-description>`,
			`alert-close.html:1:13: [legacy-markup] dismissible on <void-alert> was removed in 0.8; add <void-alert-close>`,
		}, nil},
		{"alert-actions.html", []string{
			`alert-actions.html:1:1: [part-misuse] the parts of <void-alert> are out of order; write them as <void-alert-description>, <void-alert-actions>, <void-alert-close>, in that order`,
			`alert-actions.html:2:66: [invalid-parent] <void-alert-actions> is not valid inside <void-banner>`,
		}, nil},
		{"linked-card.html", []string{
			`linked-card.html:1:25: [nested-control] <void-card> is inside <a href>; block content inside a link or a button is invalid HTML and announces badly; instead put the one link or button in the title`,
			`linked-card.html:2:23: [nested-control] <void-card> is inside <button>;`,
			`linked-card.html:3:1: [nested-control] <void-card> is a link or button (its <void-card-title> holds a control) and also holds a second control that the stretched link covers, so it cannot be clicked; instead put the one link or button in the title, any other control in the header beside the title or in the footer`,
			`linked-card.html:23:1: [nested-control] <void-card> is a link or button`,
			`linked-card.html:27:1: [nested-control] <void-card> is a link or button`,
			`linked-card.html:18:30: [nested-control] <void-row> is inside <a href>;`,
			`linked-card.html:19:3: [nested-control] <void-row> is a link or button (its <void-row-text> holds a control) and also holds a second control that`,
		}, []string{"linked-card.html:31"}},
		// ClickableRowIsReported: a row made a control itself, and not the right form.
		{"clickable-row.html", []string{
			`clickable-row.html:2:13: [host-control] role="button" does not make <void-row> a control: it gets no pointer, hover, focus ring or keys; instead put a <button> (or, for a link, an <a href>) in the <void-row-text>, which makes the whole row the target: <void-row><void-row-text><button type="button">Kiruna 3</button></void-row-text></void-row>`,
			`clickable-row.html:3:26: [host-control] role="link"`,
			`clickable-row.html:4:13: [host-control] tabindex="0"`,
		}, nil},
		{"ClickableRow.tsx", []string{
			`ClickableRow.tsx:3:15: [host-control] tabindex="0"`,
		}, nil},
		{"parts.html", []string{
			`parts.html:1:1: [missing-part] <void-popover> has no <void-popover-trigger>`,
			`parts.html:1:1: [missing-part] <void-popover> has no <void-popover-content>`,
			`parts.html:2:3: [unknown-child] <void-button> is not a part of <void-popover>, which takes only <void-popover-trigger>, <void-popover-content>; wrap the button in <void-popover-trigger>`,
			`parts.html:5:14: [legacy-markup] heading="Old" on <void-dialog> was removed in 0.8; write the title as the first child: <void-dialog-title>`,
			`parts.html:5:1: [part-misuse] the parts of <void-dialog> are out of order; write them as <void-dialog-title>, <void-dialog-actions>, in that order`,
			`parts.html:9:1: [missing-part] <void-tabs> has no <void-tabs-content>`,
			`parts.html:12:15: [legacy-markup] text="Old" on <void-tooltip> was removed in 0.8`,
			`parts.html:13:1: [missing-part] <void-card> has no <void-card-body>`,
			`parts.html:13:12: [invalid-parent] <void-dialog-title> is not valid inside <void-card>`,
			`parts.html:14:1: [missing-part] <void-collapsible> has no <void-collapsible-trigger>`,
			`parts.html:14:1: [missing-part] <void-collapsible> has no <void-collapsible-content>`,
			`parts.html:14:19: [legacy-markup] heading`,
			`parts.html:15:1: [missing-part] <void-panel> has no <void-panel-body>`,
			`parts.html:15:13: [legacy-markup] label`,
			`parts.html:16:1: [missing-part] <void-banner> has no <void-banner-description>`,
			`parts.html:16:14: [legacy-markup] dismissable`,
			`parts.html:17:1: [missing-part] <void-toast> has no <void-toast-description>`,
			`parts.html:17:13: [legacy-markup] heading`,
			`parts.html:17:27: [legacy-markup] dismissable`,
			`parts.html:18:1: [missing-part] <void-carousel> has no <void-carousel-content>`,
			`parts.html:18:16: [legacy-markup] controls`,
			`parts.html:18:53: [legacy-markup] <void-carousel-slide> no longer exists; write each slide as <void-carousel-item> inside <void-carousel-content>`,
			`parts.html:19:1: [missing-part] <void-menu> has no <void-menu-content>`,
			`parts.html:19:12: [legacy-markup] searchable`,
			`parts.html:19:23: [legacy-markup] placeholder`,
			`parts.html:19:42: [invalid-parent] <void-menu-item> is not valid inside <void-menu>`,
			`parts.html:19:68: [legacy-markup] shortcut`,
			`parts.html:20:16: [missing-part] <void-nav-menu-item> has no <void-nav-menu-trigger>`,
			`parts.html:20:36: [legacy-markup] href`,
			`parts.html:21:1: [missing-part] <void-breadcrumbs> has no <void-breadcrumbs-list>`,
			`parts.html:21:19: [invalid-parent] <void-breadcrumbs-item> is not valid inside <void-breadcrumbs>; it belongs in <void-breadcrumbs-list>`,
			`parts.html:22:48: [legacy-markup] label`,
			`parts.html:23:1: [missing-part] <void-combobox> has no <void-combobox-content>, which it needs; put the <void-option>s in <void-combobox-content>`,
			`parts.html:23:31: [invalid-parent] <void-option> is not valid inside <void-combobox>; it belongs in <void-combobox-content>`,
			`parts.html:23:1: [missing-name] <void-combobox> has no accessible name`,
			`parts.html:24:1: [legacy-markup] <void-select> no longer takes options directly; write a native <select> (with the name and the options) inside: <void-select><select name="plan">`,
			`parts.html:24:14: [unknown-attribute] unknown attribute name on <void-select>; put name on the native <select> inside`,
			`parts.html:24:1: [missing-name] <void-select> has no accessible name`,
			`parts.html:25:1: [missing-part] <void-code> has no native <pre> inside, which it needs; write the code in a native <pre><code> inside`,
			`parts.html:26:12: [invalid-parent] <void-diff-line> is not valid inside <void-diff>; it belongs in <void-diff-hunk>`,
			`parts.html:68:14: [invalid-value] color="error" is not valid on <void-avatar>; allowed: auto`,
			`parts.html:26:28: [invalid-value] kind="added" is not valid on <void-diff-line>; allowed: add|del|context`,
			`parts.html:27:35: [unknown-child] <void-combobox-content> has a native <optgroup> inside, which it does not read; write <void-option-group><void-option-group-label>`,
			`parts.html:28:84: [unknown-attribute] unknown attribute label on <void-option-group>; write the heading as <void-option-group-label>`,
			`parts.html:28:65: [missing-name] <void-option-group> has no accessible name`,
			`parts.html:29:136: [invalid-parent] <void-option-group> is not valid inside <void-option-group>; it belongs in <void-combobox-content>, <void-multiselect-content>`,
			`parts.html:30:13: [invalid-parent] <void-dropzone-trigger> is not valid inside <void-stack>; it belongs in <void-dropzone>`,
			`parts.html:31:1: [missing-part] <void-player> has no native <video> or <audio> inside, which it needs; write a native <audio controls>`,
			`parts.html:31:14: [unknown-attribute] unknown attribute src on <void-player>; put src on the native <audio> or <video> inside`,
			`parts.html:32:1: [missing-part] <void-image> has no native <img> inside, which it needs; write a native <img> inside`,
			`parts.html:33:28: [invalid-parent] <void-image-caption> is not valid inside <void-card-body>; it belongs in <void-image>`,
			`parts.html:34:22: [unknown-attribute] unknown attribute caption on <void-image>; write <void-image-caption>`,
			`parts.html:34:1: [part-misuse] <void-image> has 2 <void-image-header> parts; it takes at most 1`,
			`parts.html:35:1: [missing-part] <void-lightbox> has no <void-lightbox-trigger>, which it needs`,
			`parts.html:35:1: [missing-part] <void-lightbox> has no <void-lightbox-content>, which it needs`,
			`parts.html:36:16: [unknown-attribute] unknown attribute src on <void-lightbox>; put what is shown in <void-lightbox-content>`,
			`parts.html:37:1: [missing-name] <void-lightbox> has no accessible name`,
			`parts.html:38:74: [invalid-value] side="middle" is not valid on <void-diff-cell>; allowed: left|right`,
			`parts.html:38:88: [invalid-value] kind="gone" is not valid on <void-diff-cell>; allowed: add|del|context|empty`,
			`parts.html:39:1: [part-misuse] <void-compose-input> has 2 <void-compose-input-toolbar> parts; it takes at most 1`,
			`parts.html:38:151: [invalid-parent] <void-diff-cell> is not valid inside <void-diff>; it belongs in <void-diff-hunk>`,
			`parts.html:40:28: [invalid-parent] <void-player-caption> is not valid inside <void-card-body>; it belongs in <void-player>`,
			`parts.html:41:23: [unknown-attribute] unknown attribute caption on <void-player>; write <void-player-caption>`,
			`parts.html:41:1: [part-misuse] <void-player> has 2 <void-player-header> parts; it takes at most 1`,
			`parts.html:42:1: [part-misuse] <void-sidebar> has 2 <void-sidebar-separator> parts; it takes at most 1`,
			`parts.html:43:13: [invalid-parent] <void-sidebar-separator> is not valid inside <void-stack>; it belongs in <void-sidebar>`,
			`parts.html:44:27: [part-misuse] <void-tree-item> has 2 <void-tree-item-description> parts; it takes at most 1`,
			`parts.html:45:27: [part-misuse] the parts of <void-tree-item> are out of order; write them as <void-tree-item-label>, <void-tree-item-description>, in that order`,
			`parts.html:46:13: [invalid-parent] <void-tree-item-description> is not valid inside <void-stack>; it belongs in <void-tree-item>`,
			`parts.html:47:1: [part-misuse] <void-collapsible> has 2 <void-collapsible-actions> parts; it takes at most 1`,
			`parts.html:47:1: [part-misuse] the parts of <void-collapsible> are out of order; write them as <void-collapsible-trigger>, <void-collapsible-actions>, <void-collapsible-content>, in that order`,
			`parts.html:48:13: [invalid-parent] <void-collapsible-actions> is not valid inside <void-stack>; it belongs in <void-collapsible>`,
			`parts.html:49:1: [missing-part] <void-list-detail> has no <void-list-detail-list>, which it needs`,
			`parts.html:49:29: [missing-part] <void-list-detail-content> has no <void-list-detail-back>, which it needs`,
			`parts.html:49:19: [unknown-attribute] unknown attribute value on <void-list-detail>; write open while an item is open`,
			`parts.html:50:13: [invalid-parent] <void-list-detail-back> is not valid inside <void-stack>; it belongs in <void-list-detail-content>`,
			`parts.html:51:1: [missing-part] close-on-right-click on <void-toast> does nothing without a <void-toast-close>, and there is none`,
			`parts.html:52:1: [part-misuse] <void-file-chip> has 2 <void-file-chip-actions> parts; it takes at most 1`,
			`parts.html:53:30: [unknown-child] <void-button> is not a part of <void-file-chip>, which takes only <void-file-chip-actions>; put your own buttons in <void-file-chip-actions>`,
			`parts.html:54:13: [invalid-parent] <void-file-chip-actions> is not valid inside <void-stack>; it belongs in <void-file-chip>`,
			`parts.html:55:30: [unknown-attribute] unknown attribute menu on <void-file-chip>; write a button that opens a dropdown menu, inside the chip`,
			`parts.html:56:1: [missing-part] <void-collapsible> has no <void-collapsible-trigger>, which it needs`,
			`parts.html:56:19: [unknown-child] <void-popover> is not a part of <void-collapsible>`,
			`parts.html:56:55: [invalid-parent] <void-collapsible-trigger> is not valid inside <void-popover-trigger>; it belongs in <void-collapsible>`,
			`parts.html:56:55: [nested-control] <void-collapsible-trigger> is the control of <void-popover-trigger>, so one element is the trigger of both a <void-collapsible> and a <void-popover>: it can say which is open (aria-expanded, aria-controls) for one only, and a press acts on both; instead write the <void-collapsible-trigger> straight in <void-collapsible>, and the other component, with a button of its own, in <void-collapsible-actions> after it`,
			`parts.html:57:22: [missing-part] <void-tabs-list> has no <void-tabs-trigger>, which it needs`,
			`parts.html:57:38: [unknown-child] <void-dropdown-menu> is not a part of <void-tabs-list>`,
			`parts.html:57:86: [invalid-parent] <void-tabs-trigger> is not valid inside <void-dropdown-menu-trigger>; it belongs in <void-tabs-list>`,
			`parts.html:57:86: [nested-control] <void-tabs-trigger> is the control of <void-dropdown-menu-trigger>, so one element`,
			`parts.html:58:1: [missing-part] close-on-right-click on <void-alert> does nothing without a <void-alert-close>, and there is none`,
			`parts.html:59:1: [missing-part] close-on-right-click on <void-banner> does nothing without a <void-banner-close>, and there is none`,
			`parts.html:71:1: [unknown-element] unknown element <void-time-input> (did you mean <void-time-picker>?)`,
			`parts.html:72:1: [unknown-element] unknown element <void-time-field> (did you mean <void-time-picker>?)`,
			`parts.html:73:38: [unknown-attribute] unknown attribute hour12 on <void-time-picker>; write hour-cycle="h12" (8:45 PM) or hour-cycle="h23" (20:45); without it the locale decides`,
			`parts.html:60:22: [unknown-attribute] unknown attribute src on <void-sticker-picker>; put the pictures in stickers`,
			`parts.html:60:1: [part-misuse] <void-sticker-picker> has 2 <void-sticker-picker-empty> parts; it takes at most 1`,
			`parts.html:61:1: [missing-part] close-on-swipe on <void-toast> does nothing without a <void-toast-close>, and there is none`,
			`parts.html:61:1: [missing-part] close-on-two-finger-tap on <void-toast> does nothing without a <void-toast-close>, and there is none`,
			`parts.html:62:1: [missing-part] close-on-swipe on <void-alert> does nothing without a <void-alert-close>, and there is none`,
			`parts.html:62:1: [missing-part] close-on-two-finger-tap on <void-alert> does nothing without a <void-alert-close>, and there is none`,
			`parts.html:63:1: [missing-part] close-on-swipe on <void-banner> does nothing without a <void-banner-close>, and there is none`,
			`parts.html:63:1: [missing-part] close-on-two-finger-tap on <void-banner> does nothing without a <void-banner-close>, and there is none`,
			`parts.html:64:1: [part-misuse] <void-field> has 2 <void-field-helper> parts; it takes at most 1`,
			`parts.html:65:13: [invalid-parent] <void-field-helper> is not valid inside <void-stack>; it belongs in <void-field>`,
			`parts.html:66:26: [legacy-markup] helper="Lower case" on <void-field> was removed in 0.80; write the text after the control as <void-field-helper>text</void-field-helper>`,
			`parts.html:67:1: [missing-part] autoplay on <void-carousel> needs a <void-carousel-pause>, and there is none; people who use a keyboard, a touch screen or a screen reader cannot stop the slides; add <void-carousel-pause><button type="button"></button></void-carousel-pause> before the content`,
			`parts.html:70:55: warning: [attribute-conflict] allow-custom has no effect on <void-combobox select-only>`,
			`parts.html:70:28: [part-misuse] the parts of <void-combobox> are out of order; write them as <void-combobox-start>, <void-combobox-content>, in that order`,
			`parts.html:74:14: warning: [attribute-conflict] status-label on <void-avatar> has no effect without a status; add status="online", "away" or "offline", or remove status-label`,
			`parts.html:75:18: warning: [attribute-conflict] status-label on <void-status-dot> has no status beside it, so the state is drawn as offline whatever the word says`,
			`parts.html:76:11: [invalid-value] color="grey" is not valid on <void-tag>; allowed: default|error|warning|caution|success|info|notice|highlight|auto|neutral`,
			`parts.html:77:11: [unknown-attribute] unknown attribute tone on <void-tag>; write color="auto" for a colour picked from the text`,
		}, nil},
		{"skin.css", []string{
			`skin.css:3:3: [unknown-token] unknown token --void-mine-heavy; a working value of the skin is named --_void-mine-*`,
			`skin.css:5:3: [unknown-token] unknown token --void-card-background (did you mean --void-card-surface?)`,
			`skin.css:6:3: [unknown-token] unknown token --void-contaner-radius (did you mean --void-container-radius?)`,
			"skin.css:7:3: [unknown-token] unknown token --void-card-elevation; nothing in the library reads it: `voidable ref void-card` lists the tokens of <void-card>",
			`skin.css:8:3: [skin-knob] --void-radius is a knob, which the skin "mine" may not set; knobs belong to the theme`,
			`skin.css:9:3: [skin-ink] the skin "mine" sets --void-tooltip-surface and not --void-tooltip-ink`,
			`skin.css:10:3: [skin-ink] the skin "mine" sets --void-tabs-trigger-surface-selected and not --void-tabs-trigger-ink-selected`,
			`skin.css:13:1: [skin-selector] the skin "mine" names <void-card> in a selector; a skin is one rule, [data-void-skin="mine"] { ... }`,
			`skin.css:22:5: [skin-selector] the skin "mine" names <void-badge> in a selector`,
			`skin.css:28:3: [theme-knobs] --void-color-bg is not a knob; a [data-void-theme] rule sets knobs only`,
			`skin.css:29:3: [theme-knobs] --void-card-radius is not a knob`,
			`skin.css:30:3: [theme-knobs] background is not a knob; a [data-void-theme] rule sets knobs only (` + "`voidable ref theming` lists them): move it to a rule of your own",
		}, nil},
		{"style.html", []string{
			`style.html:2:11: [unknown-token] unknown token --void-acent-hue (did you mean --void-accent-hue?)`,
			`style.html:5:1: [unknown-element] unknown element <void-buton>`,
		}, nil},
		{"Theme.vue", []string{
			`Theme.vue:5:13: [theme-knobs] --void-shadow-md is not a knob`,
		}, nil},
	}
	for _, tt := range tests {
		t.Run(tt.file, func(t *testing.T) {
			out, err := run(t, "check", filepath.Join("testdata", "bad", tt.file))
			if !errors.Is(err, checkcmd.ErrProblems) {
				t.Fatalf("err = %v, out:\n%s", err, out)
			}
			for _, w := range tt.want {
				if !strings.Contains(out, w) {
					t.Errorf("missing %q in:\n%s", w, out)
				}
			}
			for _, n := range tt.not {
				for _, line := range strings.Split(out, "\n") {
					if strings.Contains(line, "attribute "+n) || strings.Contains(line, "["+n) || strings.Contains(line, " "+n+"=") {
						t.Errorf("unexpected finding about %q: %s", n, line)
					}
				}
			}
			if got := strings.Count(out, "\n"); got != len(tt.want) {
				t.Errorf("%d findings, want %d:\n%s", got, len(tt.want), out)
			}
		})
	}
}

// TestCheckGoodFixtures: realistic sources in testdata/good (comments that
// mention elements, TypeScript generics, arrow functions, ternaries,
// fragments, DOM properties written as JSX props) have no findings.
func TestCheckGoodFixtures(t *testing.T) {
	files, err := filepath.Glob(filepath.Join("testdata", "good", "*"))
	if err != nil || len(files) == 0 {
		t.Fatalf("no good fixtures: %v", err)
	}
	for _, f := range files {
		t.Run(filepath.Base(f), func(t *testing.T) {
			if out, err := run(t, "check", f); err != nil || out != "" {
				t.Errorf("err = %v, out:\n%s", err, out)
			}
		})
	}
}

// The tokens of an add-on package are known, and a misspelt one is still reported.
func TestCheckAddonTokens(t *testing.T) {
	for _, tt := range []struct{ name, css, want string }{
		{"documented", "void-mermaid {\n  --void-mermaid-surface: none;\n  --void-mermaid-border: red;\n  --void-mermaid-radius: 0;\n  --void-mermaid-padding: 0;\n}\n", ""},
		{"misspelt", "void-mermaid { --void-mermaid-paddding: 0; }\n", "[unknown-token] unknown token --void-mermaid-paddding (did you mean --void-mermaid-padding?)"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			file := filepath.Join(t.TempDir(), "app.css")
			if err := os.WriteFile(file, []byte(tt.css), 0o644); err != nil {
				t.Fatal(err)
			}
			out, err := run(t, "check", file)
			if tt.want == "" {
				if err != nil || out != "" {
					t.Errorf("err = %v, out:\n%s", err, out)
				}
				return
			}
			if !errors.Is(err, checkcmd.ErrProblems) || strings.Count(out, "\n") != 1 || !strings.Contains(out, tt.want) {
				t.Errorf("err = %v, want one finding %q, out:\n%s", err, tt.want, out)
			}
		})
	}
}

func TestCheckJSONAndClean(t *testing.T) {
	dir := t.TempDir()
	good := filepath.Join(dir, "ok.html")
	if err := os.WriteFile(good, []byte(`<void-button variant="filled">Go</void-button>`), 0o644); err != nil {
		t.Fatal(err)
	}
	out, err := run(t, "check", "--format", "json", good)
	if err != nil || strings.TrimSpace(out) != "[]" {
		t.Fatalf("clean check: err=%v out=%q", err, out)
	}
	out, _ = run(t, "check", "--format", "json", filepath.Join("testdata", "bad", "index.astro"))
	if !strings.Contains(out, `"rule": "invalid-value"`) || !strings.Contains(out, `"line": 7`) {
		t.Errorf("json: %s", out)
	}
}

// A selectable (many rows) table with no checkbox in a header cell is a hint: reported, and the exit status stays 0.
func TestCheckSelectAllHint(t *testing.T) {
	dir := t.TempDir()
	page := filepath.Join(dir, "table.html")
	src := `<void-table selectable aria-label="One"><table><thead><tr><th>Name</th></tr></thead><tbody><tr><td><input type="checkbox" aria-label="Row"></td></tr></tbody></table></void-table>
<void-table selectable aria-label="Two"><table><thead><tr><th><input type="checkbox" aria-label="All"></th></tr></thead><tbody><tr><td>x</td></tr></tbody></table></void-table>
<void-table selectable aria-label="Three"><table><thead><tr><th><void-checkbox aria-label="All"></void-checkbox></th></tr></thead></table></void-table>
<void-table selectable="single" aria-label="Four"><table><thead><tr><th>Name</th></tr></thead></table></void-table>
`
	if err := os.WriteFile(page, []byte(src), 0o644); err != nil {
		t.Fatal(err)
	}
	out, err := run(t, "check", page)
	if err != nil {
		t.Fatalf("a hint must not fail the check: %v\n%s", err, out)
	}
	if !strings.Contains(out, "table.html:1:") || !strings.Contains(out, "warning: [select-all]") {
		t.Errorf("no hint for the table without a header checkbox:\n%s", out)
	}
	for _, line := range []string{"table.html:2:", "table.html:3:", "table.html:4:"} {
		if strings.Contains(out, line) {
			t.Errorf("a table that selects fine was reported (%s):\n%s", line, out)
		}
	}
}

// Code that keeps something in the browser is a hint: reported, and the exit status stays 0.
func TestCheckBrowserStorageHint(t *testing.T) {
	file := filepath.Join(t.TempDir(), "layout.js")
	if err := os.WriteFile(file, []byte("const a = 1;\nlocalStorage.setItem('theme', 'dark');\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	out, err := run(t, "check", file)
	if err != nil {
		t.Fatalf("a hint must not fail the check: %v\n%s", err, out)
	}
	if !strings.Contains(out, "layout.js:2:1: warning: [browser-storage] localStorage keeps this in the browser") || strings.Count(out, "\n") != 1 {
		t.Errorf("got:\n%s", out)
	}
}

// Bare text in a row that has a control is a hint: reported, and the exit status stays 0.
func TestCheckBareTextHint(t *testing.T) {
	out, err := run(t, "check", filepath.Join("testdata", "bad", "bare-row-text.html"))
	if err != nil {
		t.Fatalf("a hint must not fail the check: %v\n%s", err, out)
	}
	for _, at := range []string{"2:13", "4:5", "8:80"} {
		if want := "bare-row-text.html:" + at + ": warning: [bare-text] <void-row-text> has text that is in no element"; !strings.Contains(out, want) {
			t.Errorf("missing %q in:\n%s", want, out)
		}
	}
	if n := strings.Count(out, "\n"); n != 3 {
		t.Errorf("%d lines, want 3:\n%s", n, out)
	}
}

// A `keys` attribute that is wrong or removes an essential key is a warning: reported, and the exit status stays 0.
func TestCheckKeysWarnings(t *testing.T) {
	dir := t.TempDir()
	page := filepath.Join(dir, "keys.html")
	src := `<void-dialog keys='{"close":[]}'><void-dialog-title>Title</void-dialog-title></void-dialog>
<void-button keys='{"activte":["Enter"]}'>One</void-button>
<void-button keys="Enter">Two</void-button>
<void-button keys='{"activate":["Enter","x"]}'>Three</void-button>
`
	if err := os.WriteFile(page, []byte(src), 0o644); err != nil {
		t.Fatal(err)
	}
	out, err := run(t, "check", page)
	if err != nil {
		t.Fatalf("warnings must not fail the check: %v\n%s", err, out)
	}
	for _, w := range []string{
		`keys.html:1:14: warning: [keys] keys on <void-dialog> leaves "close" with no key`,
		`keys.html:2:14: warning: [keys] <void-button> has no key action "activte" (did you mean activate?)`,
		`keys.html:3:14: warning: [keys] keys on <void-button> is not a JSON object`,
	} {
		if !strings.Contains(out, w) {
			t.Errorf("missing %q in:\n%s", w, out)
		}
	}
	if strings.Contains(out, "keys.html:4:") {
		t.Errorf("a valid rebinding was reported:\n%s", out)
	}
	out, _ = run(t, "check", "--format", "json", page)
	if !strings.Contains(out, `"severity": "warning"`) {
		t.Errorf("json has no severity: %s", out)
	}
}

func TestRefAndGen(t *testing.T) {
	tests := []struct {
		args []string
		want []string
	}{
		{[]string{"ref"}, []string{"elements.", "void-button Action trigger"}},
		{[]string{"ref", "void-button", "--format", "markdown"}, []string{"## `<void-button>`", "| `variant` | `outline\\|filled\\|inverse\\|ghost` |"}},
		{[]string{"ref", "void-button", "--format", "json"}, []string{`"tag": "void-button"`, `"values": [`}},
		{[]string{"ref", "void-tabs"}, []string{"keys (rebind or switch off", "next: Right Arrow (Left Arrow in right-to-left text)"}},
		{[]string{"ref", "void-dialog", "--format", "markdown"}, []string{"| Action | Default keys | What it does |", "| `close` (essential) | Escape |"}},
		{[]string{"ref", "--size"}, []string{"text     index", "276 elements"}},
		{[]string{"gen", "snippet", "void-dialog", "--lang", "jsx"}, []string{`<void-dialog size="sm" onvoid-close=`, `<void-dialog-title>Delete project</void-dialog-title>`, `<void-button color="error" variant="filled">Delete</void-button>`}},
		{[]string{"gen", "snippet", "void-dropdown-menu", "--lang", "erb"}, []string{`data-action="void-select->my-controller#handle"`}},
		{[]string{"gen", "heex"}, []string{"defmodule VoidableUI.Components do", "def status_dot(assigns) do"}},
		{[]string{"gen", "blade"}, []string{"==> resources/views/components/button.blade.php <=="}},
	}
	for _, tt := range tests {
		t.Run(strings.Join(tt.args, " "), func(t *testing.T) {
			out, err := run(t, tt.args...)
			if err != nil {
				t.Fatalf("err = %v\n%s", err, out)
			}
			for _, w := range tt.want {
				if !strings.Contains(out, w) {
					t.Errorf("missing %q in:\n%.2000s", w, out)
				}
			}
		})
	}
}

func TestGenCheckDrift(t *testing.T) {
	dir := t.TempDir()
	if _, err := run(t, "gen", "heex", "--out", dir); err != nil {
		t.Fatal(err)
	}
	if out, err := run(t, "gen", "heex", "--out", dir, "--check"); err != nil {
		t.Fatalf("fresh output drifted: %v %s", err, out)
	}
	p := filepath.Join(dir, "lib", "voidable_ui", "components.ex")
	if err := os.WriteFile(p, []byte("edited"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := run(t, "gen", "heex", "--out", dir, "--check"); err == nil {
		t.Error("want drift error")
	}
}

// TestVersionCommand: `voidable version` reports the injected build facts and
// whether the library assets are embedded, without any network access.
func TestVersionCommand(t *testing.T) {
	oldV, oldC, oldD := Version, Commit, Date
	t.Cleanup(func() { Version, Commit, Date = oldV, oldC, oldD })
	Version, Commit, Date = "1.2.3", "abc1234", "2026-01-02T03:04:05Z"
	out, err := run(t, "version")
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"voidable 1.2.3\n", "commit:   abc1234\n", "built:    2026-01-02T03:04:05Z\n", "manifest: @voidable/ui ", "assets:   ", "platform: "} {
		if !strings.Contains(out, want) {
			t.Errorf("version output lacks %q:\n%s", want, out)
		}
	}
}

// TestCheckDirectoryReadsCSS: a directory is searched for stylesheets too.
func TestCheckDirectoryReadsCSS(t *testing.T) {
	out, err := run(t, "check", filepath.Join("testdata", "bad"))
	if !errors.Is(err, checkcmd.ErrProblems) {
		t.Fatalf("err = %v", err)
	}
	if !strings.Contains(out, "skin.css:8:3: [skin-knob]") {
		t.Errorf("skin.css was not checked:\n%s", out)
	}
}
