defmodule VoidableUI.Components.InteractiveFormTest do
  use ExUnit.Case, async: true

  import Phoenix.Component
  import Phoenix.LiveViewTest

  # ==========================================================================
  # 1. Input
  # ==========================================================================

  describe "input" do
    test "renders void-input tag" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.input />
        """)

      assert html =~ "<void-input"
      assert html =~ "</void-input>"
    end

    test "renders with named attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.input type="email" placeholder="Enter email" name="user_email" value="a@b.com" size="sm" error="Invalid" />
        """)

      assert html =~ ~s(type="email")
      assert html =~ ~s(placeholder="Enter email")
      assert html =~ ~s(name="user_email")
      assert html =~ ~s(value="a@b.com")
      assert html =~ ~s(size="sm")
      assert html =~ ~s(error="Invalid")
    end

    test "has phx-hook and data-void-events with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.input events />
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-input,void-change")
    end

    test "boolean attrs render when true" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.input disabled={true} readonly={true} required={true} />
        """)

      assert html =~ "disabled"
      assert html =~ "readonly"
      assert html =~ "required"
    end

    test "boolean attrs omitted when false (default)" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.input />
        """)

      refute html =~ "disabled"
      refute html =~ "readonly"
      refute html =~ "required"
    end

    test "nil default attrs are not rendered" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.input />
        """)

      refute html =~ "type="
      refute html =~ "value="
      refute html =~ "placeholder="
      refute html =~ "name="
      refute html =~ "size="
      refute html =~ "error="
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.input id="my-input" class="custom" data-testid="test" />
        """)

      assert html =~ ~s(id="my-input")
      assert html =~ ~s(class="custom")
      assert html =~ ~s(data-testid="test")
    end
  end

  # ==========================================================================
  # 2. Textarea
  # ==========================================================================

  describe "textarea" do
    test "renders void-textarea tag" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.textarea />
        """)

      assert html =~ "<void-textarea"
      assert html =~ "</void-textarea>"
    end

    test "renders with named attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.textarea placeholder="Write..." name="body" rows={5} resize="vertical" size="lg" error="Too short" value="hello" />
        """)

      assert html =~ ~s(placeholder="Write...")
      assert html =~ ~s(name="body")
      assert html =~ ~s(rows="5")
      assert html =~ ~s(resize="vertical")
      assert html =~ ~s(size="lg")
      assert html =~ ~s(error="Too short")
      assert html =~ ~s(value="hello")
    end

    test "renders autosize and max-rows only when given" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.textarea autosize max_rows={8} />
        """)

      assert html =~ ~r/<void-textarea[^>]* autosize/
      assert html =~ ~s(max-rows="8")

      plain = rendered_to_string(~H"<VoidableUI.Components.textarea />")
      refute plain =~ "autosize"
      refute plain =~ "max-rows"
    end

    test "has phx-hook and data-void-events with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.textarea events />
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-input,void-change")
    end

    test "boolean attrs render when true" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.textarea disabled={true} readonly={true} required={true} />
        """)

      assert html =~ "disabled"
      assert html =~ "readonly"
      assert html =~ "required"
    end

    test "boolean attrs omitted when false (default)" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.textarea />
        """)

      refute html =~ "disabled"
      refute html =~ "readonly"
      refute html =~ "required"
    end

    test "nil default attrs are not rendered" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.textarea />
        """)

      refute html =~ "value="
      refute html =~ "placeholder="
      refute html =~ "name="
      refute html =~ "rows="
      refute html =~ "resize="
      refute html =~ "size="
      refute html =~ "error="
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.textarea id="ta" class="wide" />
        """)

      assert html =~ ~s(id="ta")
      assert html =~ ~s(class="wide")
    end
  end

  # ==========================================================================
  # 3. Select
  # ==========================================================================

  describe "select" do
    test "renders void-select around the native select written inside it (#52)" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.select>
          <select name="plan" required><option value="a">A</option></select>
        </VoidableUI.Components.select>
        """)

      assert html =~ "<void-select"
      assert html =~ "</void-select>"
      assert html =~ ~s(<select name="plan" required><option value="a">A</option></select>)
    end

    test "renders with named attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.select value="us" size="sm" error="Required">
          <select name="country"><option value="us">US</option></select>
        </VoidableUI.Components.select>
        """)

      assert html =~ ~s(value="us")
      assert html =~ ~s(size="sm")
      assert html =~ ~s(error="Required")
    end

    test "has phx-hook and data-void-events with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.select events><select><option value="x">X</option></select></VoidableUI.Components.select>
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-change")
    end

    test "nil default attrs are not rendered, and the form attributes are not its own" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.select><select><option value="x">X</option></select></VoidableUI.Components.select>
        """)

      refute html =~ ~r/void-select[^>]*\svalue=/
      refute html =~ ~r/void-select[^>]*\sname=/
      refute html =~ ~r/void-select[^>]*\ssize=/
      refute html =~ ~r/void-select[^>]*\serror=/
      refute html =~ ~r/void-select[^>]*\splaceholder=/
      refute html =~ ~r/void-select[^>]*\s(disabled|required)/
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.select id="sel" class="wide"><select><option value="x">X</option></select></VoidableUI.Components.select>
        """)

      assert html =~ ~s(id="sel")
      assert html =~ ~s(class="wide")
    end
  end

  # ==========================================================================
  # 4. Checkbox
  # ==========================================================================

  describe "checkbox" do
    test "renders void-checkbox tag" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.checkbox />
        """)

      assert html =~ "<void-checkbox"
      assert html =~ "</void-checkbox>"
    end

    test "renders with slot content" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.checkbox>Accept terms</VoidableUI.Components.checkbox>
        """)

      assert html =~ "Accept terms"
    end

    test "renders with named attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.checkbox name="agree" value="yes" color="primary" size="sm" />
        """)

      assert html =~ ~s(name="agree")
      assert html =~ ~s(value="yes")
      assert html =~ ~s(color="primary")
      assert html =~ ~s(size="sm")
    end

    test "has phx-hook and data-void-events with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.checkbox events />
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-change")
    end

    test "boolean attrs render when true" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.checkbox checked={true} disabled={true} indeterminate={true} />
        """)

      assert html =~ "checked"
      assert html =~ "disabled"
      assert html =~ "indeterminate"
    end

    test "boolean attrs omitted when false (default)" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.checkbox />
        """)

      refute html =~ "checked"
      refute html =~ "disabled"
      refute html =~ "indeterminate"
    end

    test "nil default attrs are not rendered" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.checkbox />
        """)

      refute html =~ "name="
      refute html =~ "value="
      refute html =~ "color="
      refute html =~ "size="
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.checkbox id="cb1" class="check" />
        """)

      assert html =~ ~s(id="cb1")
      assert html =~ ~s(class="check")
    end
  end

  # ==========================================================================
  # 5. Radio
  # ==========================================================================

  describe "radio" do
    test "renders void-radio tag" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.radio />
        """)

      assert html =~ "<void-radio"
      assert html =~ "</void-radio>"
    end

    test "renders with slot content" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.radio>Option A</VoidableUI.Components.radio>
        """)

      assert html =~ "Option A"
    end

    test "renders with named attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.radio name="color" value="red" color="danger" size="lg" />
        """)

      assert html =~ ~s(name="color")
      assert html =~ ~s(value="red")
      assert html =~ ~s(color="danger")
      assert html =~ ~s(size="lg")
    end

    test "has phx-hook and data-void-events with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.radio events />
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-change")
    end

    test "boolean attrs render when true" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.radio checked={true} disabled={true} />
        """)

      assert html =~ "checked"
      assert html =~ "disabled"
    end

    test "boolean attrs omitted when false (default)" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.radio />
        """)

      refute html =~ "checked"
      refute html =~ "disabled"
    end

    test "nil default attrs are not rendered" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.radio />
        """)

      refute html =~ "name="
      refute html =~ "value="
      refute html =~ "color="
      refute html =~ "size="
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.radio id="r1" class="opt" />
        """)

      assert html =~ ~s(id="r1")
      assert html =~ ~s(class="opt")
    end
  end

  # ==========================================================================
  # 6. RadioGroup
  # ==========================================================================

  describe "radio_group" do
    test "renders void-radio-group tag with slot content" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.radio_group>
          <VoidableUI.Components.radio value="a">A</VoidableUI.Components.radio>
        </VoidableUI.Components.radio_group>
        """)

      assert html =~ "<void-radio-group"
      assert html =~ "</void-radio-group>"
      assert html =~ "<void-radio"
    end

    test "renders with named attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.radio_group label="Pick one" value="b" name="choice" orientation="horizontal">
          <VoidableUI.Components.radio value="b">B</VoidableUI.Components.radio>
        </VoidableUI.Components.radio_group>
        """)

      assert html =~ ~s(label="Pick one")
      assert html =~ ~s(value="b")
      assert html =~ ~s(name="choice")
      assert html =~ ~s(orientation="horizontal")
    end

    test "has phx-hook and data-void-events with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.radio_group events>
          <VoidableUI.Components.radio value="x">X</VoidableUI.Components.radio>
        </VoidableUI.Components.radio_group>
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-change")
    end

    test "nil default attrs are not rendered" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.radio_group>
          <VoidableUI.Components.radio value="x">X</VoidableUI.Components.radio>
        </VoidableUI.Components.radio_group>
        """)

      refute html =~ "label="
      refute html =~ ~r/void-radio-group[^>]*\svalue=/
      refute html =~ ~r/void-radio-group[^>]*\sname=/
      refute html =~ "orientation="
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.radio_group id="rg1" class="group">
          <VoidableUI.Components.radio value="x">X</VoidableUI.Components.radio>
        </VoidableUI.Components.radio_group>
        """)

      assert html =~ ~s(id="rg1")
      assert html =~ ~s(class="group")
    end
  end

  # ==========================================================================
  # 7. CheckboxGroup
  # ==========================================================================

  describe "checkbox_group" do
    test "renders void-checkbox-group tag with slot content" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.checkbox_group>
          <VoidableUI.Components.checkbox value="a">A</VoidableUI.Components.checkbox>
        </VoidableUI.Components.checkbox_group>
        """)

      assert html =~ "<void-checkbox-group"
      assert html =~ "</void-checkbox-group>"
      assert html =~ "<void-checkbox"
    end

    test "renders with named attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.checkbox_group label="Select all" orientation="horizontal">
          <VoidableUI.Components.checkbox value="a">A</VoidableUI.Components.checkbox>
        </VoidableUI.Components.checkbox_group>
        """)

      assert html =~ ~s(label="Select all")
      assert html =~ ~s(orientation="horizontal")
    end

    test "has phx-hook and data-void-events with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.checkbox_group events>
          <VoidableUI.Components.checkbox value="a">A</VoidableUI.Components.checkbox>
        </VoidableUI.Components.checkbox_group>
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-change")
    end

    test "nil default attrs are not rendered" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.checkbox_group>
          <VoidableUI.Components.checkbox value="a">A</VoidableUI.Components.checkbox>
        </VoidableUI.Components.checkbox_group>
        """)

      refute html =~ ~r/void-checkbox-group[^>]*\slabel=/
      refute html =~ ~r/void-checkbox-group[^>]*\sorientation=/
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.checkbox_group id="cg1" class="checks">
          <VoidableUI.Components.checkbox value="a">A</VoidableUI.Components.checkbox>
        </VoidableUI.Components.checkbox_group>
        """)

      assert html =~ ~s(id="cg1")
      assert html =~ ~s(class="checks")
    end
  end

  # ==========================================================================
  # 8. Combobox
  # ==========================================================================

  describe "combobox" do
    test "renders void-combobox tag with slot content" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.combobox>
          <void-combobox-content>
            <VoidableUI.Components.option value="a">A</VoidableUI.Components.option>
          </void-combobox-content>
        </VoidableUI.Components.combobox>
        """)

      assert html =~ "<void-combobox"
      assert html =~ "</void-combobox>"
      assert html =~ "<void-option"
    end

    test "renders with named attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.combobox value="b" placeholder="Search..." name="search" size="lg" error="Not found">
          <void-combobox-content>
            <VoidableUI.Components.option value="b">B</VoidableUI.Components.option>
          </void-combobox-content>
        </VoidableUI.Components.combobox>
        """)

      assert html =~ ~s(value="b")
      assert html =~ ~s(placeholder="Search...")
      assert html =~ ~s(name="search")
      assert html =~ ~s(size="lg")
      assert html =~ ~s(error="Not found")
    end

    test "allow_custom writes allow-custom and bridges void-input" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.combobox allow_custom value="my-model" events>
          <void-combobox-content>
            <VoidableUI.Components.option value="a">A</VoidableUI.Components.option>
          </void-combobox-content>
        </VoidableUI.Components.combobox>
        """)

      assert html =~ "allow-custom"
      assert html =~ ~s(data-void-events="void-input,void-change")

      plain =
        rendered_to_string(~H"""
        <VoidableUI.Components.combobox>
          <void-combobox-content></void-combobox-content>
        </VoidableUI.Components.combobox>
        """)

      refute plain =~ "allow-custom"
      refute plain =~ "manual"
      refute plain =~ "loading"
    end

    test "manual and loading are written, and manual bridges void-input" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.combobox manual loading events>
          <void-combobox-content></void-combobox-content>
        </VoidableUI.Components.combobox>
        """)

      assert html =~ ~r/<void-combobox[^>]* manual/
      assert html =~ ~r/<void-combobox[^>]* loading/
      assert html =~ ~s(data-void-events="void-input,void-change")
    end

    test "select_only, clearable and show_arrow are written only when set" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.combobox select_only clearable show_arrow>
          <void-combobox-content></void-combobox-content>
        </VoidableUI.Components.combobox>
        """)

      assert html =~ ~r/<void-combobox[^>]* select-only/
      assert html =~ ~r/<void-combobox[^>]* clearable/
      assert html =~ ~r/<void-combobox[^>]* show-arrow/

      plain =
        rendered_to_string(~H"""
        <VoidableUI.Components.combobox>
          <void-combobox-content></void-combobox-content>
        </VoidableUI.Components.combobox>
        """)

      refute plain =~ ~r/select-only|clearable|show-arrow/
    end

    test "has phx-hook and data-void-events with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.combobox events>
          <void-combobox-content>
            <VoidableUI.Components.option value="x">X</VoidableUI.Components.option>
          </void-combobox-content>
        </VoidableUI.Components.combobox>
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-change")
    end

    test "boolean attrs render when true" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.combobox disabled={true}>
          <void-combobox-content>
            <VoidableUI.Components.option value="x">X</VoidableUI.Components.option>
          </void-combobox-content>
        </VoidableUI.Components.combobox>
        """)

      assert html =~ "disabled"
    end

    test "boolean attrs omitted when false (default)" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.combobox>
          <void-combobox-content>
            <VoidableUI.Components.option value="x">X</VoidableUI.Components.option>
          </void-combobox-content>
        </VoidableUI.Components.combobox>
        """)

      refute html =~ "disabled"
    end

    test "nil default attrs are not rendered" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.combobox>
          <void-combobox-content>
            <VoidableUI.Components.option value="x">X</VoidableUI.Components.option>
          </void-combobox-content>
        </VoidableUI.Components.combobox>
        """)

      refute html =~ ~r/void-combobox[^>]*\svalue=/
      refute html =~ ~r/void-combobox[^>]*\splaceholder=/
      refute html =~ ~r/void-combobox[^>]*\sname=/
      refute html =~ ~r/void-combobox[^>]*\ssize=/
      refute html =~ ~r/void-combobox[^>]*\serror=/
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.combobox id="cb" class="search">
          <void-combobox-content>
            <VoidableUI.Components.option value="x">X</VoidableUI.Components.option>
          </void-combobox-content>
        </VoidableUI.Components.combobox>
        """)

      assert html =~ ~s(id="cb")
      assert html =~ ~s(class="search")
    end
  end

  # ==========================================================================
  # 9. Multiselect
  # ==========================================================================

  describe "multiselect" do
    test "renders void-multiselect tag with slot content" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.multiselect>
          <void-multiselect-content>
            <VoidableUI.Components.option value="a">A</VoidableUI.Components.option>
          </void-multiselect-content>
        </VoidableUI.Components.multiselect>
        """)

      assert html =~ "<void-multiselect"
      assert html =~ "</void-multiselect>"
      assert html =~ "<void-option"
    end

    test "renders with named attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.multiselect placeholder="Pick items" name="items" size="sm" error="Required">
          <void-multiselect-content>
            <VoidableUI.Components.option value="a">A</VoidableUI.Components.option>
          </void-multiselect-content>
        </VoidableUI.Components.multiselect>
        """)

      assert html =~ ~s(placeholder="Pick items")
      assert html =~ ~s(name="items")
      assert html =~ ~s(size="sm")
      assert html =~ ~s(error="Required")
    end

    test "has phx-hook and data-void-events with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.multiselect events>
          <void-multiselect-content>
            <VoidableUI.Components.option value="x">X</VoidableUI.Components.option>
          </void-multiselect-content>
        </VoidableUI.Components.multiselect>
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-change")
    end

    test "boolean attrs render when true" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.multiselect disabled={true}>
          <void-multiselect-content>
            <VoidableUI.Components.option value="x">X</VoidableUI.Components.option>
          </void-multiselect-content>
        </VoidableUI.Components.multiselect>
        """)

      assert html =~ "disabled"
    end

    test "boolean attrs omitted when false (default)" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.multiselect>
          <void-multiselect-content>
            <VoidableUI.Components.option value="x">X</VoidableUI.Components.option>
          </void-multiselect-content>
        </VoidableUI.Components.multiselect>
        """)

      refute html =~ "disabled"
    end

    test "nil default attrs are not rendered" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.multiselect>
          <void-multiselect-content>
            <VoidableUI.Components.option value="x">X</VoidableUI.Components.option>
          </void-multiselect-content>
        </VoidableUI.Components.multiselect>
        """)

      refute html =~ "placeholder="
      refute html =~ ~r/void-multiselect[^>]*\sname=/
      refute html =~ ~r/void-multiselect[^>]*\ssize=/
      refute html =~ ~r/void-multiselect[^>]*\serror=/
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.multiselect id="ms1" class="multi">
          <void-multiselect-content>
            <VoidableUI.Components.option value="x">X</VoidableUI.Components.option>
          </void-multiselect-content>
        </VoidableUI.Components.multiselect>
        """)

      assert html =~ ~s(id="ms1")
      assert html =~ ~s(class="multi")
    end
  end

  # ==========================================================================
  # 10. Slider
  # ==========================================================================

  describe "slider" do
    test "renders void-slider tag" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.slider />
        """)

      assert html =~ "<void-slider"
    end

    test "renders with named attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.slider value={50} min={0} max={100} step={5} name="volume" size="lg" />
        """)

      assert html =~ ~s(value="50")
      assert html =~ ~s(min="0")
      assert html =~ ~s(max="100")
      assert html =~ ~s(step="5")
      assert html =~ ~s(name="volume")
      assert html =~ ~s(size="lg")
    end

    test "has phx-hook and data-void-events with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.slider events />
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-input,void-change")
    end

    test "show_value maps to show-value attribute" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.slider show_value={true} />
        """)

      assert html =~ "show-value"
    end

    test "boolean attrs render when true" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.slider disabled={true} show_value={true} />
        """)

      assert html =~ "disabled"
      assert html =~ "show-value"
    end

    test "boolean attrs omitted when false (default)" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.slider />
        """)

      refute html =~ "disabled"
      refute html =~ "show-value"
    end

    test "nil default attrs are not rendered" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.slider />
        """)

      refute html =~ "value="
      refute html =~ "min="
      refute html =~ "max="
      refute html =~ "step="
      refute html =~ "name="
      refute html =~ "size="
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.slider id="sl1" class="range" />
        """)

      assert html =~ ~s(id="sl1")
      assert html =~ ~s(class="range")
    end
  end

  # ==========================================================================
  # 11. FileUpload
  # ==========================================================================

  describe "file_upload" do
    test "renders void-file-upload tag" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.file_upload />
        """)

      assert html =~ "<void-file-upload"
    end

    test "renders with named attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.file_upload accept=".pdf,.doc" error="Too large" />
        """)

      assert html =~ ~s(accept=".pdf,.doc")
      assert html =~ ~s(error="Too large")
    end

    test "has phx-hook and data-void-events with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.file_upload events />
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-change")
    end

    test "max_size maps to max-size attribute" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.file_upload max_size={5000} />
        """)

      assert html =~ ~s(max-size="5000")
    end

    test "boolean attrs render when true" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.file_upload multiple={true} disabled={true} />
        """)

      assert html =~ "multiple"
      assert html =~ "disabled"
    end

    test "boolean attrs omitted when false (default)" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.file_upload />
        """)

      refute html =~ "multiple"
      refute html =~ "disabled"
    end

    test "nil default attrs are not rendered" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.file_upload />
        """)

      refute html =~ "accept="
      refute html =~ "max-size="
      refute html =~ "error="
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.file_upload id="fu1" class="upload" />
        """)

      assert html =~ ~s(id="fu1")
      assert html =~ ~s(class="upload")
    end
  end

  describe "dropzone, attachment_tray and file_chip" do
    test "render the tags with their attributes, and only those set" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.dropzone accept="image/*" max_files={3} multiple paste>
          <VoidableUI.Components.attachment_tray>
            <VoidableUI.Components.file_chip value="a" name="a.png" bytes={1200} progress={40} removable />
            <VoidableUI.Components.file_chip value="b" name="b.png" progress="" progress_text="Finishing…" />
            <VoidableUI.Components.file_chip value="c" name="c.png" error="Failed" hide_retry />
            <VoidableUI.Components.file_chip value="d" name="d.png">
              <void-file-chip-actions><button>Options</button></void-file-chip-actions>
            </VoidableUI.Components.file_chip>
          </VoidableUI.Components.attachment_tray>
        </VoidableUI.Components.dropzone>
        """)

      assert html =~ ~s(void-dropzone accept="image/*" max-files="3" multiple paste>)
      assert html =~ ~s(void-file-chip value="a" name="a.png" bytes="1200" progress="40" removable>)
      assert html =~ ~s(void-file-chip value="b" name="b.png" progress="" progress-text="Finishing…">)
      assert html =~ ~s(void-file-chip value="c" name="c.png" error="Failed" hide-retry>)
      assert html =~ ~r{name="d.png">\s*<void-file-chip-actions><button>Options</button></void-file-chip-actions>\s*</void-file-chip>}
    end

    test "lightbox writes its parts and nothing the caller did not set" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.lightbox lightbox_group="m1" label="report.pdf" events>
          <:trigger><button type="button">report.pdf</button></:trigger>
          <:content><iframe src="/r.pdf" title="report.pdf"></iframe></:content>
        </VoidableUI.Components.lightbox>
        """)

      assert html =~ ~s(lightbox-group="m1")
      assert html =~ ~s(label="report.pdf")
      assert html =~ ~s(data-void-events="void-show,void-hide")
      assert html =~ ~s(<void-lightbox-trigger><button type="button">report.pdf</button></void-lightbox-trigger>)
      assert html =~ ~s(void-lightbox-content><iframe src="/r.pdf")
      refute html =~ "void-lightbox-header"
      refute html =~ "void-lightbox-caption"
      refute html =~ "download-src"

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.lightbox download_src="/r.pdf?save">
          <:trigger><button type="button">r</button></:trigger>
          <:header>Ada</:header>
          <:content>Text</:content>
          <:caption>Notes</:caption>
        </VoidableUI.Components.lightbox>
        """)

      assert html =~ ~s(void-lightbox download-src="/r.pdf?save">)
      assert html =~ ~s(<void-lightbox-header>Ada</void-lightbox-header>)
      assert html =~ ~s(<void-lightbox-caption>Notes</void-lightbox-caption>)
      refute html =~ "data-void-events"
      refute html =~ ~s( id=)
    end

    test "image wraps the native img" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.image lightbox_group="m1" events={["void-expire"]} id="shot">
          <img src="/a.png" width="10" height="10" alt="Shot" />
        </VoidableUI.Components.image>
        """)

      assert html =~ ~s(lightbox-group="m1")
      assert html =~ ~s(data-void-events="void-expire")
      assert html =~ ~s(<img src="/a.png")
      refute html =~ "expires="
      refute html =~ "download-src"
      refute html =~ ~s(lightbox=)

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.image lightbox download_src="/a.png?save">
          <img src="/a.png" width="10" height="10" alt="Shot" />
        </VoidableUI.Components.image>
        """)

      assert html =~ ~s(void-image lightbox download-src="/a.png?save")
      refute html =~ "void-image-header"
      refute html =~ "void-image-caption"

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.image lightbox>
          <img src="/a.png" width="10" height="10" alt="Shot" />
          <:header>Ada</:header>
          <:caption>Text</:caption>
        </VoidableUI.Components.image>
        """)

      assert html =~ ~r{<img [^>]*>\s*<void-image-header>Ada</void-image-header>\s*<void-image-caption>Text</void-image-caption>}
    end

    test "player wraps the native media element" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.player id="clip" expires="2030-01-01T10:00:00Z">
          <audio controls src="/a.ogg"></audio>
        </VoidableUI.Components.player>
        """)

      assert html =~ ~s(void-player id="clip" expires="2030-01-01T10:00:00Z")
      assert html =~ ~s(<audio controls src="/a.ogg">)
      refute html =~ "phx-hook"
    end

    test "events on the tray listen for remove and retry" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.attachment_tray id="files" events />
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-remove,void-retry")
    end
  end

  # ==========================================================================
  # 12. Switch
  # ==========================================================================

  describe "switch" do
    test "renders void-switch tag" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.switch />
        """)

      assert html =~ "<void-switch"
    end

    test "renders with named attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.switch color="primary" size="sm" />
        """)

      assert html =~ ~s(color="primary")
      assert html =~ ~s(size="sm")
    end

    test "has phx-hook and data-void-events with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.switch events />
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-change")
    end

    test "boolean attrs render when true" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.switch checked={true} disabled={true} block={true}>
          Email alerts
        </VoidableUI.Components.switch>
        """)

      assert html =~ "checked"
      assert html =~ "disabled"
      assert html =~ "block"
      assert html =~ "Email alerts"
    end

    test "boolean attrs omitted when false (default)" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.switch />
        """)

      refute html =~ "checked"
      refute html =~ "disabled"
      refute html =~ "block"
    end

    test "nil default attrs are not rendered" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.switch />
        """)

      refute html =~ "color="
      refute html =~ "size="
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.switch id="sw1" class="toggle" />
        """)

      assert html =~ ~s(id="sw1")
      assert html =~ ~s(class="toggle")
    end
  end

  # ==========================================================================
  # 13. ComposeInput
  # ==========================================================================

  describe "compose_input" do
    test "renders void-compose-input tag" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.compose_input />
        """)

      assert html =~ "<void-compose-input"
    end

    test "renders with named attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.compose_input value="hello" placeholder="Type a message..." maxlength={500} />
        """)

      assert html =~ ~s(value="hello")
      assert html =~ ~s(placeholder="Type a message...")
      assert html =~ ~s(maxlength="500")
    end

    test "has phx-hook and data-void-events for input, change, submit, and select with events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.compose_input events />
        """)

      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-input,void-change,void-submit,void-select")
    end

    test "renders explicit parts and form attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.compose_input name="message" sending={true} required={true} rows={2} max_rows={8}>
          <void-compose-input-description>Enter to send</void-compose-input-description>
          <void-compose-input-actions>
            <void-button type="submit">Sending…</void-button>
          </void-compose-input-actions>
        </VoidableUI.Components.compose_input>
        """)

      assert html =~ ~s(name="message")
      assert html =~ "sending"
      assert html =~ "required"
      assert html =~ ~s(rows="2")
      assert html =~ ~s(max-rows="8")
      assert html =~ "<void-compose-input-description>Enter to send</void-compose-input-description>"
      assert html =~ "<void-compose-input-actions>"
    end

    test "boolean attrs render when true" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.compose_input disabled={true} open={true} />
        """)

      assert html =~ "disabled"
      assert html =~ "open"
    end

    test "boolean attrs omitted when false (default)" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.compose_input />
        """)

      refute html =~ "disabled"
    end

    test "nil default attrs are not rendered" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.compose_input />
        """)

      refute html =~ "value="
      refute html =~ "placeholder="
      refute html =~ "maxlength="
    end

    test "passes through global attributes" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.compose_input id="ci1" class="chat" />
        """)

      assert html =~ ~s(id="ci1")
      assert html =~ ~s(class="chat")
    end
  end

  describe "splitter" do
    test "renders void-splitter with orientation, disabled, step, and events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.splitter orientation="vertical" step={5} disabled={false} events>
          <void-splitter-item size="40">Top</void-splitter-item>
          <void-splitter-separator></void-splitter-separator>
          <void-splitter-item>Bottom</void-splitter-item>
        </VoidableUI.Components.splitter>
        """)

      assert html =~ "<void-splitter"
      assert html =~ ~s(orientation="vertical")
      assert html =~ ~s(step="5")
      refute html =~ "disabled"
      assert html =~ ~s(phx-hook="VoidEvent")
      assert html =~ ~s(data-void-events="void-change")
    end
  end

  describe "tree" do
    test "renders void-tree and void-tree-item with their attributes and events" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.tree aria-label="Files" value="src/app.ts" events>
          <VoidableUI.Components.tree_item value="src" open>
            <void-tree-item-label>src</void-tree-item-label>
            <void-tree-group>
              <VoidableUI.Components.tree_item value="src/app.ts">
                <void-tree-item-label>app.ts</void-tree-item-label>
              </VoidableUI.Components.tree_item>
            </void-tree-group>
          </VoidableUI.Components.tree_item>
          <VoidableUI.Components.tree_item value="lib" expandable events>
            <void-tree-item-label>lib</void-tree-item-label>
          </VoidableUI.Components.tree_item>
        </VoidableUI.Components.tree>
        """)

      assert html =~ "<void-tree"
      assert html =~ ~s(aria-label="Files")
      assert html =~ ~s(value="src/app.ts")
      assert html =~ ~s(data-void-events="void-change")
      assert html =~ ~s(data-void-events="void-open,void-close")
      assert html =~ "expandable"
      refute html =~ "selection="
      refute html =~ "disabled"
    end
  end

  describe "toolbar" do
    test "renders void-toolbar with only the attributes the caller set" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.toolbar label="Formatting" orientation="vertical">
          <button>Bold</button>
        </VoidableUI.Components.toolbar>
        """)

      assert html =~ "<void-toolbar"
      assert html =~ ~s(label="Formatting")
      assert html =~ ~s(orientation="vertical")
      refute html =~ "data-void-events"

      plain =
        rendered_to_string(~H"""
        <VoidableUI.Components.toolbar><button>Bold</button></VoidableUI.Components.toolbar>
        """)

      refute plain =~ "label="
      refute plain =~ "orientation="
    end
  end

  describe "deck" do
    test "renders void-deck and void-deck-item with their attributes and no event bridge" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.deck value="name">
          <VoidableUI.Components.deck_item name="name" active>Name</VoidableUI.Components.deck_item>
          <VoidableUI.Components.deck_item name="plan">Plan</VoidableUI.Components.deck_item>
        </VoidableUI.Components.deck>
        """)

      assert html =~ "<void-deck"
      assert html =~ ~s(value="name")
      refute html =~ "data-void-events"
      refute html =~ "phx-hook"
      assert html =~ ~r/void-deck-item name="name" active/
      assert html =~ ~r/void-deck-item name="plan">/
      refute html =~ "direction="
    end
  end

  describe "list_detail" do
    test "renders void-list-detail with open and the event bridge only when asked" do
      assigns = %{}

      html =
        rendered_to_string(~H"""
        <VoidableUI.Components.list_detail id="orders" open events={true}>
          Orders
        </VoidableUI.Components.list_detail>
        """)

      assert html =~ "<void-list-detail"
      assert html =~ ~r/id="orders"\s+open/
      assert html =~ ~s(data-void-events="void-close")
      assert html =~ "Orders"

      plain =
        rendered_to_string(~H"""
        <VoidableUI.Components.list_detail>Orders</VoidableUI.Components.list_detail>
        """)

      refute plain =~ "open"
      refute plain =~ "phx-hook"
      refute plain =~ "data-void-events"
    end
  end
end
