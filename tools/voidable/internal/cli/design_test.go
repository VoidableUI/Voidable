package cli

import (
	"errors"
	"os"
	"path/filepath"
	"regexp"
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
