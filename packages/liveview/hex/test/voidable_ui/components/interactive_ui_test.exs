defmodule VoidableUI.Components.InteractiveUITest do
  use ExUnit.Case, async: true

  import Phoenix.LiveViewTest
  import Phoenix.Component, only: [sigil_H: 2]

  # ===========================================================================
  # 1. Button (interactive -- void-click, has slot)
  # ===========================================================================

  describe "button" do
    test "renders <void-button> with slot content" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.button>Click me</VoidableUI.Components.button>
        """)

      assert html =~ "<void-button"
      assert html =~ "</void-button>"
      assert html =~ "Click me"
    end

    test "includes VoidEvent hook and data-void-events with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.button events>OK</VoidableUI.Components.button>
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-click")
    end

    test "renders named attributes when provided" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.button variant="primary" color="blue" type="submit" size="lg">Go</VoidableUI.Components.button>
        """)

      assert html =~ ~s(variant="primary")
      assert html =~ ~s(color="blue")
      assert html =~ ~s(type="submit")
      assert html =~ ~s(size="lg")
    end

    test "omits nil-default attributes when not set" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.button>Go</VoidableUI.Components.button>
        """)

      refute html =~ "variant="
      refute html =~ "color="
      refute html =~ "type="
      refute html =~ "size="
    end

    test "renders disabled boolean when true" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.button disabled={true}>No</VoidableUI.Components.button>
        """)

      assert html =~ "disabled"
    end

    test "omits disabled when false (default)" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.button>Go</VoidableUI.Components.button>
        """)

      refute html =~ "disabled"
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.button id="my-btn" class="extra">Go</VoidableUI.Components.button>
        """)

      assert html =~ ~s(id="my-btn")
      assert html =~ ~s(class="extra")
    end
  end

  # ===========================================================================
  # 2. Alert (interactive -- void-close, has slot)
  # ===========================================================================

  describe "alert" do
    test "renders <void-alert> with slot content" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.alert>Warning!</VoidableUI.Components.alert>
        """)

      assert html =~ "<void-alert"
      assert html =~ "</void-alert>"
      assert html =~ "Warning!"
    end

    test "includes VoidEvent hook and data-void-events with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.alert events>Msg</VoidableUI.Components.alert>
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-close")
    end

    test "renders named attributes when provided" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.alert color="red" variant="outlined" hide_icon close_on_right_click close_on_swipe close_on_two_finger_tap>
          Err
        </VoidableUI.Components.alert>
        """)

      assert html =~ ~s(color="red")
      assert html =~ ~s(variant="outlined")
      assert html =~ " hide-icon"
      assert html =~ " close-on-right-click"
      assert html =~ " close-on-swipe"
      assert html =~ " close-on-two-finger-tap"
    end

    test "omits nil-default attributes when not set" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.alert>Msg</VoidableUI.Components.alert>
        """)

      refute html =~ "color="
      refute html =~ "variant="
      refute html =~ "hide-icon"
      refute html =~ "close-on-right-click"
      refute html =~ "close-on-swipe"
      refute html =~ "close-on-two-finger-tap"
    end

    test "renders the close part the author writes and has no dismissible attribute" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.alert events>
          <void-alert-description>Msg</void-alert-description>
          <void-alert-close><button type="button" aria-label="Dismiss"></button></void-alert-close>
        </VoidableUI.Components.alert>
        """)

      assert html =~ "void-alert-close"
      assert html =~ ~s(data-void-events="void-close")
      refute html =~ "dismissible"
      refute html =~ "void-dismiss"
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.alert id="alert-1">Msg</VoidableUI.Components.alert>
        """)

      assert html =~ ~s(id="alert-1")
    end
  end

  # ===========================================================================
  # 3. Tag (interactive -- void-remove, has slot)
  # ===========================================================================

  describe "tag" do
    test "renders <void-tag> with slot content" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.tag>Elixir</VoidableUI.Components.tag>
        """)

      assert html =~ "<void-tag"
      assert html =~ "</void-tag>"
      assert html =~ "Elixir"
    end

    test "includes VoidEvent hook and data-void-events with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.tag events>Tag</VoidableUI.Components.tag>
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-remove")
    end

    test "renders named attributes when provided" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.tag color="auto" color_key={42} size="sm" style="--void-tag-color: #3b82f6">Tag</VoidableUI.Components.tag>
        """)

      assert html =~ ~s(color="auto")
      assert html =~ ~s(color-key="42")
      assert html =~ ~s(style="--void-tag-color: #3b82f6")
      assert html =~ ~s(size="sm")
    end

    test "omits nil-default attributes when not set" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.tag>Tag</VoidableUI.Components.tag>
        """)

      refute html =~ "color="
      refute html =~ "size="
    end

    test "renders removable boolean when true" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.tag removable={true}>Tag</VoidableUI.Components.tag>
        """)

      assert html =~ "removable"
    end

    test "omits removable when false (default)" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.tag>Tag</VoidableUI.Components.tag>
        """)

      refute html =~ "removable"
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.tag id="tag-1" class="highlight">Tag</VoidableUI.Components.tag>
        """)

      assert html =~ ~s(id="tag-1")
      assert html =~ ~s(class="highlight")
    end
  end

  # ===========================================================================
  # 4. Dialog (interactive -- void-close, has slot)
  # ===========================================================================

  describe "dialog" do
    test "renders <void-dialog> with slot content" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.dialog>Dialog body</VoidableUI.Components.dialog>
        """)

      assert html =~ "<void-dialog"
      assert html =~ "</void-dialog>"
      assert html =~ "Dialog body"
    end

    test "includes VoidEvent hook and data-void-events with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.dialog events>Body</VoidableUI.Components.dialog>
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-close")
    end

    test "renders named attributes when provided" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.dialog size="lg">Body</VoidableUI.Components.dialog>
        """)

      assert html =~ ~s(size="lg")
    end

    test "omits nil-default attributes when not set" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.dialog>Body</VoidableUI.Components.dialog>
        """)

      refute html =~ "heading="
      refute html =~ "size="
    end

    test "renders open boolean when true" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.dialog open={true}>Body</VoidableUI.Components.dialog>
        """)

      assert html =~ "open"
    end

    test "omits open when false (default)" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.dialog>Body</VoidableUI.Components.dialog>
        """)

      refute html =~ ~r/\sopen[\s>]/
    end

    test "renders no hide-close by default" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.dialog>Body</VoidableUI.Components.dialog>
        """)

      refute html =~ "hide-close"
    end

    test "renders hide-close when set" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.dialog hide_close>Body</VoidableUI.Components.dialog>
        """)

      assert html =~ "hide-close"
      refute html =~ "closable"
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.dialog id="dlg-1">Body</VoidableUI.Components.dialog>
        """)

      assert html =~ ~s(id="dlg-1")
    end
  end

  # ===========================================================================
  # 5. Drawer (interactive -- void-close, has slot)
  # ===========================================================================

  describe "drawer" do
    test "renders <void-drawer> with slot content" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.drawer>Drawer body</VoidableUI.Components.drawer>
        """)

      assert html =~ "<void-drawer"
      assert html =~ "</void-drawer>"
      assert html =~ "Drawer body"
    end

    test "includes VoidEvent hook and data-void-events with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.drawer events>Body</VoidableUI.Components.drawer>
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-close")
    end

    test "renders named attributes when provided" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.drawer side="right" size="md">Body</VoidableUI.Components.drawer>
        """)

      assert html =~ ~s(side="right")
      assert html =~ ~s(size="md")
    end

    test "omits nil-default attributes when not set" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.drawer>Body</VoidableUI.Components.drawer>
        """)

      refute html =~ "side="
      refute html =~ "size="
      refute html =~ "heading="
    end

    test "renders open boolean when true" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.drawer open={true}>Body</VoidableUI.Components.drawer>
        """)

      assert html =~ "open"
    end

    test "omits open when false (default)" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.drawer>Body</VoidableUI.Components.drawer>
        """)

      refute html =~ ~r/\sopen[\s>]/
    end

    test "renders no hide-close by default" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.drawer>Body</VoidableUI.Components.drawer>
        """)

      refute html =~ "hide-close"
    end

    test "renders hide-close when set" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.drawer hide_close>Body</VoidableUI.Components.drawer>
        """)

      assert html =~ "hide-close"
      refute html =~ "closable"
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.drawer id="drawer-1" class="wide">Body</VoidableUI.Components.drawer>
        """)

      assert html =~ ~s(id="drawer-1")
      assert html =~ ~s(class="wide")
    end
  end

  # ===========================================================================
  # 6. Popover (interactive -- void-close, has slot)
  # ===========================================================================

  describe "popover" do
    test "renders <void-popover> with slot content" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.popover>Popover content</VoidableUI.Components.popover>
        """)

      assert html =~ "<void-popover"
      assert html =~ "</void-popover>"
      assert html =~ "Popover content"
    end

    test "includes VoidEvent hook and data-void-events with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.popover events>Content</VoidableUI.Components.popover>
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-close")
    end

    test "renders named attributes when provided" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.popover side="top" trigger="click">Content</VoidableUI.Components.popover>
        """)

      assert html =~ ~s(side="top")
      assert html =~ ~s(trigger="click")
    end

    test "omits nil-default attributes when not set" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.popover>Content</VoidableUI.Components.popover>
        """)

      refute html =~ "side="
      refute html =~ "trigger="
    end

    test "renders open boolean when true" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.popover open={true}>Content</VoidableUI.Components.popover>
        """)

      assert html =~ "open"
    end

    test "omits open when false (default)" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.popover>Content</VoidableUI.Components.popover>
        """)

      refute html =~ ~r/\sopen[\s>]/
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.popover id="pop-1">Content</VoidableUI.Components.popover>
        """)

      assert html =~ ~s(id="pop-1")
    end
  end

  # ===========================================================================
  # 7. Toast (interactive -- void-close, has slot)
  # ===========================================================================

  describe "toast" do
    test "renders <void-toast> with slot content" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.toast>Saved!</VoidableUI.Components.toast>
        """)

      assert html =~ "<void-toast"
      assert html =~ "</void-toast>"
      assert html =~ "Saved!"
    end

    test "includes VoidEvent hook and data-void-events with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.toast events>Msg</VoidableUI.Components.toast>
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-close")
    end

    test "renders named attributes when provided" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.toast color="success" duration={5000} close_on_right_click close_on_swipe close_on_two_finger_tap>
          Msg
        </VoidableUI.Components.toast>
        """)

      assert html =~ ~s(color="success")
      assert html =~ ~s(duration="5000")
      assert html =~ " close-on-right-click"
      assert html =~ " close-on-swipe"
      assert html =~ " close-on-two-finger-tap"
    end

    test "omits nil-default attributes when not set" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.toast>Msg</VoidableUI.Components.toast>
        """)

      refute html =~ "color="
      refute html =~ "duration="
      refute html =~ "close-on-right-click"
      refute html =~ "close-on-swipe"
      refute html =~ "close-on-two-finger-tap"
    end

    test "renders the parts the author writes, with no structure of its own" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.toast>
          <void-toast-title>Done</void-toast-title>
          <void-toast-description>Saved</void-toast-description>
          <void-toast-close><button type="button" aria-label="Dismiss">x</button></void-toast-close>
        </VoidableUI.Components.toast>
        """)

      assert html =~ "<void-toast-title>Done</void-toast-title>"
      assert html =~ "void-toast-close"
      refute html =~ "dismissable"
      refute html =~ "heading="
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.toast id="toast-1">Msg</VoidableUI.Components.toast>
        """)

      assert html =~ ~s(id="toast-1")
    end
  end

  # ===========================================================================
  # 8. Tabs (interactive -- void-change, has slot)
  # ===========================================================================

  describe "tabs" do
    test "renders <void-tabs> with slot content" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.tabs>Tab panels here</VoidableUI.Components.tabs>
        """)

      assert html =~ "<void-tabs"
      assert html =~ "</void-tabs>"
      assert html =~ "Tab panels here"
    end

    test "includes VoidEvent hook and data-void-events with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.tabs events>Tabs</VoidableUI.Components.tabs>
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-change")
    end

    test "renders named attributes when provided" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.tabs value="tab-1" size="sm">Tabs</VoidableUI.Components.tabs>
        """)

      assert html =~ ~s(value="tab-1")
      assert html =~ ~s(size="sm")
    end

    test "renders variant when provided and omits it otherwise" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.tabs variant="strip">Tabs</VoidableUI.Components.tabs>
        """)

      assert html =~ ~s(variant="strip")

      plain =
        rendered_to_string(~H"""
        <VoidableUI.Components.tabs>Tabs</VoidableUI.Components.tabs>
        """)

      refute plain =~ "variant="
    end

    test "omits nil-default attributes when not set" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.tabs>Tabs</VoidableUI.Components.tabs>
        """)

      refute html =~ "value="
      refute html =~ "size="
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.tabs id="tabs-1" class="full-width">Tabs</VoidableUI.Components.tabs>
        """)

      assert html =~ ~s(id="tabs-1")
      assert html =~ ~s(class="full-width")
    end
  end

  # ===========================================================================
  # 9. AccordionItem (interactive -- void-open and void-close, has slot)
  # ===========================================================================

  describe "accordion_item" do
    test "renders <void-accordion-item> with slot content" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.accordion_item>Details here</VoidableUI.Components.accordion_item>
        """)

      assert html =~ "<void-accordion-item"
      assert html =~ "</void-accordion-item>"
      assert html =~ "Details here"
    end

    test "includes VoidEvent hook and data-void-events with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.accordion_item events>Content</VoidableUI.Components.accordion_item>
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-open,void-close")
    end

    test "renders named attributes when provided" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.accordion_item><void-accordion-trigger>Section 1</void-accordion-trigger><void-accordion-content>Content</void-accordion-content></VoidableUI.Components.accordion_item>
        """)

      assert html =~ "<void-accordion-trigger>Section 1</void-accordion-trigger>"
    end

    test "omits nil-default attributes when not set" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.accordion_item>Content</VoidableUI.Components.accordion_item>
        """)

      refute html =~ "heading="
    end

    test "renders open boolean when true" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.accordion_item open={true}>Content</VoidableUI.Components.accordion_item>
        """)

      assert html =~ "open"
    end

    test "omits open when false (default)" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.accordion_item>Content</VoidableUI.Components.accordion_item>
        """)

      refute html =~ ~r/\sopen[\s>]/
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.accordion_item id="acc-item-1">Content</VoidableUI.Components.accordion_item>
        """)

      assert html =~ ~s(id="acc-item-1")
    end
  end

  # ===========================================================================
  # 10. Pagination (interactive -- void-change, no slot)
  # ===========================================================================

  describe "pagination" do
    test "renders <void-pagination> self-closing tag" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.pagination />
        """)

      assert html =~ "<void-pagination"
    end

    test "includes VoidEvent hook and data-void-events with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.pagination events />
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-change")
    end

    test "renders named attributes when provided" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.pagination total={10} value={3} siblings={1} size="sm" />
        """)

      assert html =~ ~s(total="10")
      assert html =~ ~s(value="3")
      assert html =~ ~s(siblings="1")
      assert html =~ ~s(size="sm")
    end

    test "omits nil-default attributes when not set" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.pagination />
        """)

      refute html =~ "total="
      refute html =~ "value="
      refute html =~ "siblings="
      refute html =~ "size="
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.pagination id="pager" />
        """)

      assert html =~ ~s(id="pager")
    end
  end

  # ===========================================================================
  # 11. Hamburger (interactive -- void-toggle, no slot)
  # ===========================================================================

  describe "hamburger" do
    test "renders the hamburger as a self-closing tag" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.hamburger aria-label="Menu" />
        """)

      assert html =~ "<void-hamburger"
    end

    test "includes VoidEvent hook and data-void-events with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.hamburger events />
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-open,void-close")
    end

    test "renders named attributes when provided" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.hamburger size="lg" />
        """)

      assert html =~ ~s(size="lg")
    end

    test "omits nil-default attributes when not set" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.hamburger />
        """)

      refute html =~ "size="
    end

    test "renders open boolean when true" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.hamburger open={true} />
        """)

      assert html =~ "open"
    end

    test "omits open when false (default)" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.hamburger />
        """)

      refute html =~ " open"
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.hamburger id="burger" class="nav-toggle" />
        """)

      assert html =~ ~s(id="burger")
      assert html =~ ~s(class="nav-toggle")
    end
  end

  describe "emoji_picker" do
    test "writes custom entries as JSON, and bridges the paging events only under manual" do
      assigns = %{custom: [%{value: "id-1", label: ":party:", src: "/party.png"}]}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.emoji_picker id="p" custom={@custom} manual events />
        """)

      [json] = Regex.run(~r/ custom="([^"]*)"/, html, capture: :all_but_first)

      assert json |> String.replace("&quot;", "\"") |> Jason.decode!() == [
               %{"value" => "id-1", "label" => ":party:", "src" => "/party.png"}
             ]

      assert html =~ " manual"
      assert html =~ "void-input,void-load-more"

      html = rendered_to_string(~H"<VoidableUI.Components.emoji_picker id=\"p\" events />")
      refute html =~ "custom="
      refute html =~ "manual"
      refute html =~ "void-load-more"
    end
  end

  describe "time_picker" do
    test "renders its attributes and bridges void-change" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.time_picker
          id="t"
          name="doors"
          value="20:45"
          min="08:00"
          max="23:00"
          step={15}
          hour_cycle="h12"
          events
        />
        """)

      assert html =~ "<void-time-picker"
      assert html =~ ~s(value="20:45")
      assert html =~ ~s(step="15")
      assert html =~ ~s(hour-cycle="h12")
      assert html =~ ~s(name="doors")
      assert html =~ "void-change"

      html = rendered_to_string(~H"<VoidableUI.Components.time_picker id=\"t\" />")
      refute html =~ "hour-cycle"
      refute html =~ "step="
    end
  end

  describe "sticker_picker" do
    test "writes stickers as JSON, renders its children, and bridges the paging events only under manual" do
      assigns = %{stickers: [%{value: "id-1", label: "Party", src: "/party.gif"}]}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.sticker_picker id="s" stickers={@stickers} manual events>
          <p>Nothing yet</p>
        </VoidableUI.Components.sticker_picker>
        """)

      [json] = Regex.run(~r/ stickers="([^"]*)"/, html, capture: :all_but_first)

      assert json |> String.replace("&quot;", "\"") |> Jason.decode!() == [
               %{"value" => "id-1", "label" => "Party", "src" => "/party.gif"}
             ]

      assert html =~ "<p>Nothing yet</p>"
      assert html =~ "void-input,void-load-more"

      html = rendered_to_string(~H"<VoidableUI.Components.sticker_picker id=\"s\" events />")
      refute html =~ "stickers="
      refute html =~ "manual"
      refute html =~ "void-load-more"
    end
  end

  describe "the event bridge is opt-in" do
    test "no hook and no event list without events, so phx-click on the element is LiveView's alone" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.button phx-click="count">Count</VoidableUI.Components.button>
        <VoidableUI.Components.input name="q" />
        <VoidableUI.Components.dialog open={false} heading="D">Body</VoidableUI.Components.dialog>
        """)

      refute html =~ "phx-hook"
      refute html =~ "data-void-events"
      assert html =~ ~s(phx-click="count")
    end

    test "a list or a comma-separated string names the events to push" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.input name="q" events={["void-change"]} />
        <VoidableUI.Components.dialog heading="D" events="void-close">Body</VoidableUI.Components.dialog>
        """)

      assert html =~ ~s(data-void-events="void-change")
      assert html =~ ~s(data-void-events="void-close")
      refute html =~ "void-input,void-change"
      assert length(String.split(html, ~s(phx-hook="VoidEvent"))) == 3
    end

    test "false and an empty list attach nothing" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.button events={false}>A</VoidableUI.Components.button>
        <VoidableUI.Components.button events={[]}>B</VoidableUI.Components.button>
        """)

      refute html =~ "phx-hook"
    end
  end
end
