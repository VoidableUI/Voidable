package cli

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/VoidableUI/Voidable/tools/voidable/internal/domain"
)

// TestPrefixIsOptional: every element, add-on, CSS-only pattern and part is
// found by its tag without void-, with the same output.
func TestPrefixIsOptional(t *testing.T) {
	ctx := context.Background()
	lib, err := (&services{}).library(ctx)
	if err != nil {
		t.Fatal(err)
	}
	var addons, cssOnly, parts int
	for _, e := range lib.Catalog().Elements {
		short, ok := strings.CutPrefix(e.Tag, domain.TagPrefix)
		if !ok {
			t.Errorf("%s does not start with %s", e.Tag, domain.TagPrefix)
			continue
		}
		if e.Addon {
			addons++
		}
		if e.CSSOnly {
			cssOnly++
		}
		if e.PartOf != "" {
			parts++
		}
		r, err := lib.Reference(ctx, short)
		if err != nil {
			t.Errorf("Reference(%q): %v", short, err)
			continue
		}
		if r.Tag != e.Tag {
			t.Errorf("Reference(%q) is %s", short, r.Tag)
		}
		want, err := lib.Snippet(ctx, e.Tag, domain.LangHTML)
		if err != nil {
			t.Fatal(err)
		}
		got, err := lib.Snippet(ctx, short, domain.LangHTML)
		if err != nil {
			t.Errorf("Snippet(%q): %v", short, err)
			continue
		}
		if *got != *want {
			t.Errorf("Snippet(%q) differs from Snippet(%q)", short, e.Tag)
		}
	}
	if addons == 0 || cssOnly == 0 || parts == 0 {
		t.Errorf("the catalog has %d add-ons, %d CSS-only elements and %d parts; want some of each", addons, cssOnly, parts)
	}
}

func TestPrefixIsOptionalOnTheCommandLine(t *testing.T) {
	tests := []struct{ short, full []string }{
		{[]string{"ref", "carousel"}, []string{"ref", "void-carousel"}},
		{[]string{"ref", "carousel", "void-button", "dialog-title"}, []string{"ref", "void-carousel", "void-button", "void-dialog-title"}},
		{[]string{"ref", "card", "--format", "json"}, []string{"ref", "void-card", "--format", "json"}},
		{[]string{"gen", "snippet", "dialog", "--lang", "erb"}, []string{"gen", "snippet", "void-dialog", "--lang", "erb"}},
	}
	for _, tt := range tests {
		t.Run(strings.Join(tt.short, " "), func(t *testing.T) {
			want, err := run(t, tt.full...)
			if err != nil {
				t.Fatal(err)
			}
			got, err := run(t, tt.short...)
			if err != nil {
				t.Fatal(err)
			}
			if got != want {
				t.Errorf("output differs from %v:\n%.500s", tt.full, got)
			}
		})
	}
}

// TestUnknownNameSuggests: Execute exits 2 on any error but check's problems
// and gen's drift, so an ErrUnknownElement is an exit 2.
func TestUnknownNameSuggests(t *testing.T) {
	tests := []struct {
		args []string
		want string
	}{
		{[]string{"ref", "carusel"}, `unknown element "carusel" (did you mean <void-carousel>?)`},
		{[]string{"ref", "void-carusel"}, `unknown element "void-carusel" (did you mean <void-carousel>?)`},
		{[]string{"ref", "button", "carusel"}, `unknown element "carusel" (did you mean <void-carousel>?)`},
		{[]string{"ref", "chart"}, `unknown element "chart" (did you mean <void-bar-chart> or <void-line-chart> or <void-donut-chart>?)`},
		{[]string{"ref", "nonsense-widget"}, `unknown element "nonsense-widget"`},
		{[]string{"gen", "snippet", "carusel"}, `unknown element "carusel" (did you mean <void-carousel>?)`},
	}
	for _, tt := range tests {
		t.Run(strings.Join(tt.args, " "), func(t *testing.T) {
			out, err := run(t, tt.args...)
			if !errors.Is(err, domain.ErrUnknownElement) {
				t.Fatalf("err = %v, want ErrUnknownElement", err)
			}
			if err.Error() != tt.want {
				t.Errorf("err = %q, want %q", err, tt.want)
			}
			if out != "" {
				t.Errorf("printed %.200q before the error", out)
			}
		})
	}
}
