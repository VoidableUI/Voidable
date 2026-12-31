package cli

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"

	checkcmd "github.com/VoidableUI/Voidable/tools/voidable/cmd/check"
)

const rowButton = `<void-button>Share</void-button>`

const rowMenu = `<void-dropdown-menu align="end">
  <void-dropdown-menu-trigger><void-button variant="ghost" aria-label="More actions"><svg></svg></void-button></void-dropdown-menu-trigger>
  <void-dropdown-menu-content>
    <void-dropdown-menu-item value="move">Move</void-dropdown-menu-item>
    <void-dropdown-menu-item value="duplicate">Duplicate</void-dropdown-menu-item>
    <void-dropdown-menu-item value="export">Export</void-dropdown-menu-item>
    <void-dropdown-menu-item value="archive">Archive</void-dropdown-menu-item>
    <void-dropdown-menu-separator></void-dropdown-menu-separator>
    <void-dropdown-menu-item value="delete" destructive>Delete</void-dropdown-menu-item>
  </void-dropdown-menu-content>
</void-dropdown-menu>`

func actions(controls ...string) string {
	return "<void-actions>" + strings.Join(controls, "\n") + "</void-actions>"
}

func writePage(t *testing.T, name, src string) string {
	t.Helper()
	page := filepath.Join(t.TempDir(), name)
	if err := os.WriteFile(page, []byte(src), 0o644); err != nil {
		t.Fatal(err)
	}
	return page
}

// designCheck runs `voidable design-check` on one file. Without --strict it
// exits 0 whatever it finds, so an error fails the test.
func designCheck(t *testing.T, name, src string) string {
	t.Helper()
	out, err := run(t, "design-check", writePage(t, name, src))
	if err != nil {
		t.Fatalf("design-check failed: %v\n%s", err, out)
	}
	return out
}

var fiveControls = actions(rowButton, rowButton, rowButton, rowButton, rowButton)

func TestDesignCheckReportsFiveControls(t *testing.T) {
	out := designCheck(t, "row.html", fiveControls)
	for _, want := range []string{"row.html:1:1: [crowded-actions]", "holds 5 controls", "One line holds at most four controls.", "https://voidable.dev/guides/style-guide/#four-controls", "<void-dropdown-menu>", `aria-label="More actions"`} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %q in:\n%s", want, out)
		}
	}
}

func TestDesignCheckAcceptsFourControls(t *testing.T) {
	if out := designCheck(t, "row.html", actions(rowButton, rowButton, rowButton, rowButton)); out != "" {
		t.Errorf("four controls were reported:\n%s", out)
	}
}

func TestDesignCheckAcceptsThreeControlsAndAMenu(t *testing.T) {
	if out := designCheck(t, "row.html", actions(rowButton, rowButton, rowButton, rowMenu)); out != "" {
		t.Errorf("three controls and a menu were reported:\n%s", out)
	}
}

func TestDesignCheckFindingsExitZero(t *testing.T) {
	out, err := run(t, "design-check", "--format", "json", writePage(t, "row.html", fiveControls))
	if err != nil {
		t.Fatalf("findings are advice and must exit 0: %v\n%s", err, out)
	}
	if !strings.Contains(out, `"rule": "crowded-actions"`) {
		t.Errorf("json: %s", out)
	}
}

func TestDesignCheckStrictFindingsExitOne(t *testing.T) {
	// The root command turns ErrProblems into exit status 1.
	if out, err := run(t, "design-check", "--strict", writePage(t, "row.html", fiveControls)); !errors.Is(err, checkcmd.ErrProblems) {
		t.Fatalf("err = %v, want ErrProblems\n%s", err, out)
	}
	if out, err := run(t, "design-check", "--strict", writePage(t, "row.html", actions(rowButton))); err != nil {
		t.Fatalf("nothing found must exit 0: %v\n%s", err, out)
	}
}

func TestCheckSaysNothingAboutCrowdedActions(t *testing.T) {
	out, err := run(t, "check", writePage(t, "row.html", fiveControls))
	if err != nil || out != "" {
		t.Fatalf("check judged a design rule: err=%v\n%s", err, out)
	}
}

func TestDesignCheckCountsRowControls(t *testing.T) {
	five := strings.Repeat(rowButton, 5)
	tip := `<void-tooltip><void-tooltip-trigger>` + rowButton + `</void-tooltip-trigger><void-tooltip-content>Share it</void-tooltip-content></void-tooltip>`
	tests := []struct {
		name, file, src string
		want            bool
	}{
		{"a menu is one control", "a.html", actions(rowButton, rowButton, rowButton, rowButton, rowMenu), true},
		{"a tooltip on a button is one control", "a.html", actions(tip, tip, tip, tip), false},
		{"native buttons and links count", "a.html", actions(`<button type="button">Move</button>`, `<a href="/x">Export</a>`, rowButton, rowButton, rowButton), true},
		{"a link inside a void-button is that button", "a.html", actions(strings.Repeat(`<void-button><a href="/x">Move</a></void-button>`, 4)), false},
		{"text and states are no controls", "a.html", actions(`<void-state>Idle</void-state>`, `<span>3 selected</span>`, rowButton, rowButton, rowButton, rowButton), false},
		{"a dialog beside its button is not in the row", "a.html", actions(rowButton, rowButton, rowButton, rowButton, `<void-dialog><void-dialog-title>Delete</void-dialog-title><void-dialog-actions>`+five+`</void-dialog-actions></void-dialog>`), false},
		{"a toolbar is not judged", "a.html", `<void-toolbar label="Formatting">` + five + `</void-toolbar>`, false},
		{"a toolbar in a row is not the row", "a.html", actions(`<void-toolbar label="Formatting">` + five + `</void-toolbar>`), false},
		{"ERB in the labels", "a.html.erb", actions(strings.Repeat(`<void-button><%= link_to t(".move"), move_path %></void-button>`, 5)), true},
		{"ERB branches", "a.html.erb", `<void-actions><% if a %>` + strings.Repeat(rowButton, 3) + `<% else %>` + strings.Repeat(rowButton, 2) + `</void-actions>`, false},
		{"JSX ternary", "a.jsx", `const x = <void-actions>{busy ? <>` + strings.Repeat(rowButton, 3) + `</> : <>` + strings.Repeat(rowButton, 2) + `</>}</void-actions>`, false},
		{"Blade branches", "a.blade.php", `<void-actions>@if ($a) ` + strings.Repeat(rowButton, 3) + ` @else ` + strings.Repeat(rowButton, 2) + ` @endif</void-actions>`, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if out := designCheck(t, tt.file, tt.src); strings.Contains(out, "crowded-actions") != tt.want {
				t.Errorf("reported = %v, want %v:\n%s", !tt.want, tt.want, out)
			}
		})
	}
}

func reactPage(imports string, controls ...string) string {
	return imports + "\n\nexport const Row = () => (\n  <void-actions>\n" + strings.Join(controls, "\n") + "\n  </void-actions>\n);\n"
}

const (
	reactImport = `import { Button, DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, Tooltip, TooltipTrigger, TooltipContent } from '@voidable/ui-react';`
	reactButton = `<Button onClick={() => { share(); }}>Share</Button>`
	reactMenu   = `<DropdownMenu align="end">
  <DropdownMenuTrigger><Button variant="ghost" aria-label="More actions"><svg /></Button></DropdownMenuTrigger>
  <DropdownMenuContent>
    <DropdownMenuItem value="move">Move</DropdownMenuItem>
    <DropdownMenuItem value="export">Export</DropdownMenuItem>
  </DropdownMenuContent>
</DropdownMenu>`
)

var (
	fiveReactButtons     = reactPage(reactImport, slices.Repeat([]string{reactButton}, 5)...)
	threeReactAndAMenu   = reactPage(reactImport, reactButton, reactButton, reactButton, reactMenu)
	fiveButtonsElsewhere = reactPage(`import { Button } from './button';
import { Input } from '@voidable/ui-react';`, slices.Repeat([]string{reactButton}, 5)...)
)

func TestDesignCheckReportsFiveImportedReactButtons(t *testing.T) {
	for _, file := range []string{"row.jsx", "row.tsx"} {
		out := designCheck(t, file, fiveReactButtons)
		for _, want := range []string{file + ":4:3: [crowded-actions]", "holds 5 controls"} {
			if !strings.Contains(out, want) {
				t.Errorf("missing %q in:\n%s", want, out)
			}
		}
	}
}

func TestDesignCheckAcceptsThreeReactButtonsAndADropdownMenu(t *testing.T) {
	if out := designCheck(t, "row.tsx", threeReactAndAMenu); out != "" {
		t.Errorf("three buttons and a menu were reported:\n%s", out)
	}
}

func TestDesignCheckIgnoresButtonsFromAnotherPackage(t *testing.T) {
	if out := designCheck(t, "row.tsx", fiveButtonsElsewhere); out != "" {
		t.Errorf("another package's buttons were reported:\n%s", out)
	}
}

func TestCheckSaysNothingAboutReactRows(t *testing.T) {
	for name, src := range map[string]string{"five": fiveReactButtons, "menu": threeReactAndAMenu, "elsewhere": fiveButtonsElsewhere} {
		if out, err := run(t, "check", writePage(t, "row.tsx", src)); err != nil || out != "" {
			t.Errorf("%s: check judged a React row: err=%v\n%s", name, err, out)
		}
	}
}

func TestDesignCheckCountsReactControls(t *testing.T) {
	row := func(imports string, controls ...string) string { return reactPage(imports, controls...) }
	times := func(n int, control string) string { return strings.Repeat(control+"\n", n) }
	tip := `<Tooltip><TooltipTrigger>` + reactButton + `</TooltipTrigger><TooltipContent>Share it</TooltipContent></Tooltip>`
	tests := []struct {
		name, src string
		want      bool
	}{
		{"renamed on import", row(`import { Button as Action } from "@voidable/ui-react"`, times(5, `<Action>Go</Action>`)), true},
		{"the original name of a renamed import is something else", row("import { Button as Action } from '@voidable/ui-react';\nimport { Button } from './button';", times(5, reactButton)), false},
		{"another component renamed to Button", row(`import { Badge as Button } from '@voidable/ui-react';`, times(5, reactButton)), false},
		{"namespace import", row(`import * as V from '@voidable/ui-react';`, times(5, `<V.Button>Go</V.Button>`)), true},
		{"import over several lines with comments", row("import {\n  // the button, }\n  Button,\n  /* and */ type ButtonProps,\n} from '@voidable/ui-react';", times(5, reactButton)), true},
		{"type import", row("import type { Button } from '@voidable/ui-react';", times(5, reactButton)), false},
		{"import in a comment", row("// import { Button } from '@voidable/ui-react';\n/*\nimport { Button } from '@voidable/ui-react';\n*/\nimport { Button } from './button';", times(5, reactButton)), false},
		{"no import", row("", times(5, reactButton)), false},
		{"self-closing buttons", row(reactImport, times(5, `<Button aria-label="Go" />`)), true},
		{"mixed with elements", row(reactImport, times(2, reactButton), times(2, rowButton), `<a href="/x">Open</a>`), true},
		{"a menu is one control", row(reactImport, times(4, reactButton), reactMenu), true},
		{"a tooltip on a button is one control", row(reactImport, times(4, tip)), false},
		{"five tooltips on buttons", row(reactImport, times(5, tip)), true},
		{"inside another component", row(reactImport, `<Can do="edit">`+times(5, reactButton)+`</Can>`), false},
		{"ternary", row(reactImport, `{busy ? <>`+times(3, reactButton)+`</> : <>`+times(2, reactButton)+`</>}`), false},
		{"&& is not counted", row(reactImport, times(4, reactButton), `{owner && `+reactButton+`}`, `{admin && <button type="button">Delete</button>}`), false},
		{"map is not counted", row(reactImport, times(4, reactButton), `{links.map((l) => { return <Button key={l.id}>{l.name}</Button>; })}`), false},
		{"&& beside five that are always there", row(reactImport, times(3, reactButton), `{owner && `+reactButton+`}`, times(2, reactButton)), true},
		{"&& around elements", row("", times(4, rowButton), `{owner && `+rowButton+`}`), false},
		{"a row that is itself in an expression", "import { Button } from '@voidable/ui-react';\nconst x = <div>{open && <void-actions>" + times(5, reactButton) + "</void-actions>}</div>;", true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if out := designCheck(t, "a.tsx", tt.src); strings.Contains(out, "crowded-actions") != tt.want {
				t.Errorf("reported = %v, want %v:\n%s", !tt.want, tt.want, out)
			}
		})
	}
}

// The column is the one in the file, also after wrappers on the same line.
func TestDesignCheckReactPosition(t *testing.T) {
	src := "import { Badge, Button } from '@voidable/ui-react';\nconst x = <p><Badge>1</Badge><void-actions>" + strings.Repeat(reactButton, 5) + "</void-actions></p>;"
	if out := designCheck(t, "a.tsx", src); !strings.Contains(out, "a.tsx:2:30: ") {
		t.Errorf("wrong position:\n%s", out)
	}
}

// The names the design check derives from the manifest are the ones the React
// package exports, for the same elements.
func TestReactComponentsMatchTheReactPackage(t *testing.T) {
	src, err := os.ReadFile(filepath.Join("..", "..", "..", "..", "packages", "react", "src", "components.tsx"))
	if err != nil {
		t.Fatal(err)
	}
	lib, err := (&services{}).library(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	names := lib.ReactComponents()
	wrappers := regexp.MustCompile(`\(\s*'(void-[a-z0-9-]+)',\s*'([A-Z]\w*)'`).FindAllSubmatch(src, -1)
	if len(wrappers) == 0 {
		t.Fatal("no wrappers found")
	}
	wrapped := map[string]bool{}
	for _, m := range wrappers {
		tag, name := string(m[1]), string(m[2])
		wrapped[tag] = true
		if names[name] != tag {
			t.Errorf("%s wraps <%s>, but the design check takes it for <%s>", name, tag, names[name])
		}
	}
	for name, tag := range names {
		if el, err := lib.Lookup(tag); err != nil || (!el.CSSOnly && !wrapped[tag]) {
			t.Errorf("%s (<%s>) has no wrapper: %v", name, tag, err)
		}
	}
}

// The live example of the docs: eight actions as two buttons and a menu, the
// destructive one last after a separator, and nothing for either check to say.
func TestDocsRowExamplePassesBothChecks(t *testing.T) {
	page := filepath.Join("..", "..", "..", "..", "docs", "src", "content", "docs", "patterns", "page-head.mdx")
	src, err := os.ReadFile(page)
	if err != nil {
		t.Fatal(err)
	}
	m := regexp.MustCompile("(?s)export const more = `(.*?)`;").FindSubmatch(src)
	if m == nil {
		t.Fatalf("%s has no example named more", page)
	}
	example := string(m[1])
	for _, command := range [][]string{{"check"}, {"design-check", "--strict"}} {
		if out, err := run(t, append(command, writePage(t, "example.html", example))...); err != nil || out != "" {
			t.Errorf("%v reports the example: %v\n%s", command, err, out)
		}
	}
	last := -1
	for _, want := range []string{">Rename</void-button>", ">Share</void-button>", `aria-label="More actions"`, ">Move<", ">Duplicate<", ">Export<", ">Make private<", ">Archive<", "<void-dropdown-menu-separator>", "destructive>Delete<"} {
		i := strings.Index(example, want)
		if i <= last {
			t.Errorf("%q is missing or out of order in the example", want)
		}
		last = i
	}
}
