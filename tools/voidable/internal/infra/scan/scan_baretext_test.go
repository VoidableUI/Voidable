package scan

import (
	"context"
	"testing"

	"github.com/VoidableUI/Voidable/tools/voidable/internal/domain"
)

// Bare text is static text that no element holds, unless something beside it may write that element.
func TestScanBareText(t *testing.T) {
	tests := []struct {
		name string
		lang domain.Lang
		in   string
		want bool
	}{
		{"text", domain.LangHTML, `Offset`, true},
		{"text beside an element", domain.LangHTML, `Offset<span>mm</span>`, true},
		{"text after an empty element", domain.LangHTML, `<br>Offset`, true},
		{"text after an icon", domain.LangHTML, `<svg viewBox="0 0 1 1"><path d="M0 0"/></svg> Offset`, true},
		{"spaces and a comment", domain.LangHTML, "\n  <!-- x --> \n", false},
		{"text in elements", domain.LangHTML, `<span>A <b>b</b> c</span> <p>d</p>`, false},
		{"an expression alone", domain.LangJSX, `{label}`, false},
		{"text beside an expression", domain.LangJSX, `Offset {unit}`, true},
		{"an expression in an element", domain.LangJSX, `<span>Offset {unit}</span>`, false},
		{"a fragment", domain.LangJSX, `<><span>Offset</span></>`, false},
		{"a component", domain.LangJSX, `<Label>Offset</Label>`, false},
		{"mustache alone", domain.LangVue, `{{ label }}`, false},
		{"lit expression alone", domain.LangLit, `${label}`, false},
		{"erb expression alone", domain.LangERB, `<%= label %>`, false},
		{"erb block that may write the element", domain.LangERB, `<%= link_to path do %>Offset<% end %>`, false},
		{"erb in an element beside text", domain.LangERB, `Offset <span><%= unit %></span>`, true},
		{"blade directive that may write the element", domain.LangBlade, `@component('label') Offset @endcomponent`, false},
		{"heex component", domain.LangHEEx, `<.link navigate="/">Offset</.link>`, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			src := "<void-row-text>" + tt.in + "</void-row-text>"
			tags, err := Scanner{}.Scan(context.Background(), []byte(src), tt.lang)
			if err != nil || len(tags) != 1 {
				t.Fatalf("tags = %v, err = %v", tags, err)
			}
			if got := tags[0].Content.BareText; got != tt.want {
				t.Errorf("BareText = %v, want %v", got, tt.want)
			}
		})
	}
}
