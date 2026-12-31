package cli

import (
	"strings"
	"testing"
)

const tabsRule = "[tabs-as-navigation]"

// tabs is a <void-tabs> with two tabs; label and panel are what the first tab
// and its panel hold.
func tabs(label, panel string) string {
	return `<void-tabs value="a">
  <void-tabs-list>
    <void-tabs-trigger value="a">` + label + `</void-tabs-trigger>
    <void-tabs-trigger value="b">Stations</void-tabs-trigger>
  </void-tabs-list>
  <void-tabs-content value="a">` + panel + `</void-tabs-content>
  <void-tabs-content value="b">Stations</void-tabs-content>
</void-tabs>`
}

func jsx(markup string) string { return "export const App = () => (\n" + markup + "\n);\n" }

var (
	plainTabs = tabs("Overview", "Text")
	reactTabs = `<Tabs value="a"><TabsList><TabsTrigger value="a"><a href="/">Overview</a></TabsTrigger></TabsList><TabsContent value="a">Text</TabsContent></Tabs>`
)

func TestTabsAsMainNavigationAreReported(t *testing.T) {
	const page = `<void-page><h1>Overview</h1></void-page>`
	tests := []struct{ name, file, src, what string }{
		{"bar of a shell", "a.html", `<void-shell><void-nav-bar>` + plainTabs + `</void-nav-bar><main></main></void-shell>`, "is in the bar"},
		{"bar without a shell", "a.html", `<void-nav-bar><void-brand>Meridian</void-brand><div>` + plainTabs + `</div></void-nav-bar>`, "is in the bar"},
		{"bar, in a layout element", "a.html", `<void-nav-bar><void-stack>` + plainTabs + `</void-stack></void-nav-bar>`, "is in the bar"},
		{"native header of a shell", "a.html", `<void-shell><header>` + plainTabs + `</header><main></main></void-shell>`, "is in the header"},
		{"native navigation of a shell", "a.html", `<void-shell><nav>` + plainTabs + `</nav><main></main></void-shell>`, "is in the navigation"},
		{"a page in a panel", "a.html", tabs("Overview", page), "a whole page"},
		{"a page in a panel, inside main", "a.html", `<void-shell><void-nav-bar><void-brand>Meridian</void-brand></void-nav-bar><main>` + tabs("Overview", page) + `</main></void-shell>`, "a whole page"},
		{"main in a panel", "a.html", tabs("Overview", `<main><h1>Overview</h1></main>`), "a whole page"},
		{"main in a panel, in a layout element", "a.html", tabs("Overview", `<void-stack><main>Text</main></void-stack>`), "a whole page"},
		{"a tab with a link", "a.html", tabs(`<a href="/">Overview</a>`, ""), "holds a link"},
		{"a tab with a link, in a sidebar", "a.html", `<void-shell nav="side"><void-sidebar>` + tabs(`<a href="/">Overview</a>`, "") + `</void-sidebar><main></main></void-shell>`, "holds a link"},
		{"JSX bar", "a.jsx", jsx(`<void-nav-bar>` + plainTabs + `</void-nav-bar>`), "is in the bar"},
		{"JSX page", "a.tsx", jsx(tabs("Overview", `<void-page>{children}</void-page>`)), "a whole page"},
		{"JSX links from a list", "a.tsx", jsx(`<void-tabs><void-tabs-list>{pages.map((p) => <void-tabs-trigger key={p.id} value={p.id}><a href={p.href}>{p.name}</a></void-tabs-trigger>)}</void-tabs-list></void-tabs>`), "holds a link"},
		{"React components, a link", "a.tsx", "import { Tabs, TabsList, TabsTrigger, TabsContent } from '@voidable/ui-react';\n" + jsx(reactTabs), "holds a link"},
		{"React components, the bar", "a.tsx", "import { NavBar, Tabs, TabsList, TabsTrigger, TabsContent } from '@voidable/ui-react';\n" + jsx(`<NavBar>`+strings.ReplaceAll(reactTabs, `<a href="/">Overview</a>`, "Overview")+`</NavBar>`), "is in the bar"},
		{"Vue", "a.vue", `<template>` + tabs(`<a :href="home">Overview</a>`, "") + `</template>`, "holds a link"},
		{"Vue page", "a.vue", `<template>` + tabs("Overview", `<main v-if="open"><slot /></main>`) + `</template>`, "a whole page"},
		{"Svelte", "a.svelte", `{#if ready}<void-nav-bar>` + plainTabs + `</void-nav-bar>{/if}`, "is in the bar"},
		{"Svelte link", "a.svelte", tabs(`<a href={home}>Overview</a>`, ""), "holds a link"},
		{"HEEx", "a.html.heex", `<void-nav-bar>` + tabs("{@title}", "") + `</void-nav-bar>`, "is in the bar"},
		{"HEEx page", "a.html.heex", tabs("Overview", `<void-page>{render_slot(@inner_block)}</void-page>`), "a whole page"},
		{"ERB", "a.html.erb", `<void-shell><void-nav-bar>` + tabs(`<%= t(".overview") %>`, "") + `</void-nav-bar><main><%= yield %></main></void-shell>`, "is in the bar"},
		{"ERB link", "a.html.erb", tabs(`<a href="<%= root_path %>">Overview</a>`, ""), "holds a link"},
		{"Blade", "a.blade.php", `@auth <void-nav-bar>` + tabs("{{ $title }}", "") + `</void-nav-bar> @endauth`, "is in the bar"},
		{"Blade page", "a.blade.php", tabs("Overview", `<main>@yield('content')</main>`), "a whole page"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			out := designCheck(t, tt.file, tt.src)
			if strings.Count(out, tabsRule) != 1 {
				t.Fatalf("want one finding:\n%s", out)
			}
			for _, want := range []string{tt.what, "never tabs", "style-guide/#main-navigation", "<void-nav-links>", `<void-shell nav="side">`} {
				if !strings.Contains(out, want) {
					t.Errorf("missing %q in:\n%s", want, out)
				}
			}
			if out, err := run(t, "check", writePage(t, tt.file, tt.src)); err != nil || strings.Contains(out, tabsRule) {
				t.Errorf("check judged a design rule: err=%v\n%s", err, out)
			}
		})
	}
}

func TestTabsInsideAPageAreFine(t *testing.T) {
	const bar = `<void-nav-bar><void-nav-links><a href="/">Overview</a></void-nav-links></void-nav-bar>`
	linked := tabs(`<a href="/">Overview</a>`, "Text")
	pages := tabs("Overview", `<void-page>Text</void-page>`)
	lists := tabs("Chats", `<void-nav-links><a href="/chats/1">Ada</a><a href="/chats/2">Grace</a></void-nav-links>`)
	tests := []struct{ name, file, src string }{
		{"on their own", "a.html", plainTabs},
		{"in a page", "a.html", `<void-shell>` + bar + `<main><void-page>` + plainTabs + `</void-page></main></void-shell>`},
		{"with a link, in a page", "a.html", `<void-page>` + linked + `</void-page>`},
		{"with a link, in main", "a.html", `<main>` + linked + `</main>`},
		{"in a section", "a.html", `<void-section>` + linked + `</void-section>`},
		{"in a native section", "a.html", `<section>` + linked + `</section>`},
		{"in a card", "a.html", `<void-card><void-card-body>` + linked + `</void-card-body></void-card>`},
		{"in a dialog", "a.html", `<void-dialog><void-dialog-title>Settings</void-dialog-title><void-dialog-body>` + linked + `</void-dialog-body></void-dialog>`},
		{"in a drawer", "a.html", `<void-drawer><void-drawer-title>Settings</void-drawer-title><void-drawer-body>` + linked + `</void-drawer-body></void-drawer>`},
		{"in a popover of the bar", "a.html", `<void-nav-bar><void-popover><void-popover-trigger><void-button>Inbox</void-button></void-popover-trigger><void-popover-content>` + plainTabs + `</void-popover-content></void-popover></void-nav-bar>`},
		{"in the bar of a pane inside main", "a.html", `<main><void-nav-bar>` + plainTabs + `</void-nav-bar></main>`},
		{"in a page's own header", "a.html", `<void-shell nav="side"><void-sidebar><void-nav-links><a href="/">Overview</a></void-nav-links></void-sidebar><header>` + plainTabs + `</header></void-shell>`},
		{"two lists of links in a sidebar", "a.html", `<void-shell nav="side"><void-sidebar>` + lists + `</void-sidebar><main></main></void-shell>`},
		{"two lists in a sidebar, JSX", "a.tsx", jsx(`<void-shell nav="side"><void-sidebar>` + lists + `</void-sidebar><main>{children}</main></void-shell>`)},
		{"around pages, below a navigation", "a.html", `<void-shell>` + bar + `<main>` + pages + `</main></void-shell>`},
		{"an application shown in a panel", "a.html", tabs("Preview", `<void-shell>`+bar+`<main><void-page>Text</void-page></main></void-shell>`)},
		{"a framework component between", "a.tsx", jsx(`<void-nav-bar><Popover>` + plainTabs + `</Popover></void-nav-bar>`)},
		{"with a link, in a framework component", "a.tsx", jsx(`<Card>` + linked + `</Card>`)},
		{"a tab with an anchor that is no link", "a.html", tabs(`<a>Overview</a>`, "")},
		{"a segmented control", "a.html", `<void-nav-bar><void-segmented-control><void-segment value="a">Day</void-segment></void-segmented-control></void-nav-bar>`},
		{"text that mentions the tag", "a.md", "Don't put `<void-tabs>` in a `<void-nav-bar>`, nor `<main>` in it."},
		{"a comment", "a.html", `<void-nav-bar><!-- ` + plainTabs + ` --></void-nav-bar>`},
		{"a string that names main", "a.tsx", jsx(tabs("Overview", `{"<main>"}`))},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if out := designCheck(t, tt.file, tt.src); out != "" {
				t.Errorf("reported:\n%s", out)
			}
		})
	}
}
