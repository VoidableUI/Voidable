defmodule VoidableUI.Components.StableIdTest do
  use ExUnit.Case, async: true

  import Phoenix.LiveViewTest
  import Phoenix.Component, only: [sigil_H: 2]

  defp id_of(html) do
    [_, id] = Regex.run(~r/ id="([^"]+)"/, html)
    id
  end

  defp ids(html), do: ~r/ id="([^"]*)"/ |> Regex.scan(html) |> Enum.map(&List.last/1)

  defp component(name), do: VoidableUI.Components.__components__()[name]
  defp takes?(component, attr), do: Enum.any?(component.attrs, &(&1.name == attr))

  # Renders a component by name, as HEEx would: its defaults, a slot with text and something in each required attribute.
  defp render(name, component, given) do
    defaults = for %{name: attr, opts: opts} <- component.attrs, Keyword.has_key?(opts, :default), into: %{}, do: {attr, opts[:default]}
    required = for %{name: attr, required: true, type: type} <- component.attrs, into: %{}, do: {attr, if(type == :integer, do: 1, else: "x")}
    slots = for %{name: slot} <- component.slots, into: %{}, do: {slot, []}
    slot = [%{__slot__: :inner_block, inner_block: fn _, _ -> "x" end}]

    assigns =
      %{__changed__: nil, rest: %{}}
      |> Map.merge(slots)
      |> Map.merge(defaults)
      |> Map.merge(required)
      |> Map.put(:inner_block, slot)
      |> Map.merge(given)

    VoidableUI.Components |> apply(name, [assigns]) |> rendered_to_string()
  end

  test "the radios of a group and plain buttons share no id" do
    assigns = %{}

    html =
      rendered_to_string(~H"""
      <VoidableUI.Components.radio_group name="plan" label="Plan">
        <VoidableUI.Components.radio value="free">Free</VoidableUI.Components.radio>
        <VoidableUI.Components.radio value="pro">Pro</VoidableUI.Components.radio>
        <VoidableUI.Components.radio value="team">Team</VoidableUI.Components.radio>
      </VoidableUI.Components.radio_group>
      <VoidableUI.Components.button>Save</VoidableUI.Components.button>
      <VoidableUI.Components.button>Cancel</VoidableUI.Components.button>
      """)

    assert ids(html) == Enum.uniq(ids(html))
  end

  test "no component renders an id the caller did not set" do
    for {name, 1} <- VoidableUI.Components.__info__(:functions), component = component(name) do
      html = render(name, component, %{})
      assert ids(html) == [], "#{name} renders #{inspect(ids(html))}"
    end
  end

  test "every component with events renders an id, which its hook needs" do
    for {name, 1} <- VoidableUI.Components.__info__(:functions), component = component(name), takes?(component, :events) do
      html = render(name, component, %{events: true})
      assert html =~ ~s(phx-hook="VoidEvent"), "#{name} has no hook"
      assert [_] = ids(html), "#{name} has no id"
      # Turned off again, it needs none.
      assert ids(render(name, component, %{events: []})) == []
      assert ids(render(name, component, %{events: false})) == []
    end
  end

  test "a hook or phx-update of the caller's own keeps an id too" do
    assigns = %{}

    assert [_] = ids(rendered_to_string(~H"<VoidableUI.Components.button phx-hook='Mine'>x</VoidableUI.Components.button>"))
    assert [_] = ids(rendered_to_string(~H"<VoidableUI.Components.toolbar phx-update='ignore'>x</VoidableUI.Components.toolbar>"))
  end

  test "a resizable sidebar has an id, for its separator to refer to" do
    assigns = %{}

    assert [id] = ids(rendered_to_string(~H"<VoidableUI.Components.sidebar resizable>x</VoidableUI.Components.sidebar>"))
    assert id =~ ~r/^void-sidebar-\d+$/
  end

  test "siblings that differ in their value have different ids with events" do
    assigns = %{}

    html =
      rendered_to_string(~H"""
      <VoidableUI.Components.radio :for={v <- ~w(free pro team)} name="plan" value={v} events>x</VoidableUI.Components.radio>
      <VoidableUI.Components.checkbox :for={v <- ~w(css js)} name="skills[]" value={v} events>x</VoidableUI.Components.checkbox>
      <VoidableUI.Components.tree_item :for={v <- ~w(a b)} value={v} events>x</VoidableUI.Components.tree_item>
      <VoidableUI.Components.reaction :for={v <- ~w(yes no)} value={v} events>x</VoidableUI.Components.reaction>
      <VoidableUI.Components.file_chip :for={v <- ~w(1 2)} name="a.pdf" value={v} events />
      """)

    assert length(ids(html)) == 11
    assert ids(html) == Enum.uniq(ids(html))
  end

  test "generated id is identical across renders" do
    assigns = %{}

    render = fn ->
      rendered_to_string(~H"""
      <VoidableUI.Components.button phx-click="save" events>Save</VoidableUI.Components.button>
      """)
    end

    assert id_of(render.()) == id_of(render.())
  end

  test "generated id differs by name" do
    assigns = %{}

    a = rendered_to_string(~H"<VoidableUI.Components.input name='a' events />")
    b = rendered_to_string(~H"<VoidableUI.Components.input name='b' events />")

    refute id_of(a) == id_of(b)
  end

  test "generated id ignores changing values and classes" do
    assigns = %{}

    a = rendered_to_string(~H"<VoidableUI.Components.input name='q' value='1' class='x' events />")
    b = rendered_to_string(~H"<VoidableUI.Components.input name='q' value='2' class='y' events />")

    assert id_of(a) == id_of(b)
  end

  test "an explicit id wins" do
    assigns = %{}

    html = rendered_to_string(~H"<VoidableUI.Components.input id='mine' name='q' />")
    assert id_of(html) == "mine"
  end

  test "dialog and drawer render hide-close only when set" do
    assigns = %{}

    open = rendered_to_string(~H"<VoidableUI.Components.dialog>x</VoidableUI.Components.dialog>")
    refute open =~ "hide-close"

    drawer =
      rendered_to_string(
        ~H"<VoidableUI.Components.drawer hide_close>x</VoidableUI.Components.drawer>"
      )

    assert drawer =~ "hide-close"
    refute drawer =~ "closable"
  end

  test "phx-update passes through to the element when opted in" do
    assigns = %{}

    html =
      rendered_to_string(~H"""
      <VoidableUI.Components.select id="s" phx-update="ignore"><option value="a">A</option></VoidableUI.Components.select>
      """)

    assert html =~ ~s(phx-update="ignore")
  end
end
