defmodule VoidableUI.Components do
  @moduledoc """
  HEEx function components for all Voidable web components.

  Each function component renders the corresponding `<void-*>` custom element tag.

  ## Events

  Use LiveView's own bindings first: `phx-click` on a button, tag, card or
  menu item, and `phx-change` / `phx-submit` on the form around the controls
  (every control submits under its `name`). For a Voidable event the server
  needs that no binding covers (a dialog the user closed, a tab the user
  selected outside a form), pass `events`: `true` pushes every event the
  component dispatches, a list such as `events={["void-close"]}` (or a
  comma-separated string) only those. The component then renders
  `phx-hook="VoidEvent"` and `data-void-events`, and each event arrives as
  `handle_event("void-close", %{"id" => ..., "name" => ..., "detail" => ...}, socket)`.
  Without `events` no hook is attached, so nothing is pushed that the server
  must handle.

  ## Ids

  `phx-hook` needs a stable DOM id. When you do not pass `id`, one is derived
  from the component kind, its `name` and its `phx-*` attributes, so it stays
  the same across re-renders. Pass an explicit `id` when you render several
  otherwise identical anonymous components on one page.

  ## Explicit parts

  Dialog, drawer, popover, hover card, dropdown menu, tooltip, tabs, card,
  alert and accordion items are written with explicit parts: plain
  `<void-*-title>`, `<void-*-trigger>`, `<void-*-content>`... tags that the
  component finds and wires up, never moving them. Write the parts as plain
  tags inside the function component:

      <.dialog id="confirm" open={@confirming}>
        <void-dialog-title>Delete project</void-dialog-title>
        <void-dialog-description>This cannot be undone.</void-dialog-description>
        <void-dialog-actions>
          <.button phx-click="delete">Delete</.button>
        </void-dialog-actions>
      </.dialog>

  The parts need no `phx-update="ignore"`: LiveView can patch them freely.

  ## `phx-update="ignore"`

  Some Voidable components still move their light-DOM children into
  Lit-rendered wrappers, which a LiveView patch can disturb. `phx-update="ignore"` protects
  that structure, but LiveView then also skips every non-`data-*` attribute
  update and all child updates for that element. Because that would block
  legitimate server updates (`open`, `value`, `error`, dynamic options or menu
  items), it is **not** applied automatically. Opt in per element, with a
  stable id, where the server renders the element once and the client owns it
  afterwards, for example a `scroll_area` with static content:

      <.scroll_area id="terms" phx-update="ignore">
        <p>…</p>
      </.scroll_area>

  Good candidates: `scroll_area` and `checkbox_group` *when their content is
  static*. Components with explicit parts (the pickers `select`, `combobox` and
  `multiselect` among them) need none: their children stay where you write
  them. Avoid it on `dialog`/`drawer` (the server
  drives `open`), `input`, `checkbox`, `switch` and other value-bound controls.

  ## Booleans

  Every boolean is off when it is absent. Something drawn by default is
  turned off with a `hide_*` attribute (`hide_close` on `dialog` and
  `drawer`, `hide_border` on `nav_bar`, `hide_input` on `color_picker`,
  `hide_icon` on `alert` and `error_fallback`, `hide_value`, `hide_tick_min` and
  `hide_tick_max` on `gauge`), rendered as a plain boolean attribute.
  """

  use Phoenix.Component

  @events_doc """
  Voidable events to push to the LiveView through the `VoidEvent` hook: `true`
  for every event the component dispatches, or a list (or comma-separated
  string) of event names. Off by default.
  """

  # The data-void-events value for `events`, or nil (no hook) when it is unset.
  defp void_events(nil, _all), do: nil
  defp void_events(false, _all), do: nil
  defp void_events(true, all), do: all
  defp void_events([], _all), do: nil
  defp void_events(names, _all) when is_list(names), do: Enum.join(names, ",")
  defp void_events("", _all), do: nil
  defp void_events(names, _all) when is_binary(names), do: names

  defp void_hook(events), do: if(void_events(events, ""), do: "VoidEvent")

  # Stable id for components that need one (`phx-hook` requires an id).
  #
  # The id is derived from the component kind, its `name` and its `phx-*` /
  # `data-testid` attributes, so it is identical on every re-render of the same
  # element (a fresh id would make LiveView replace the node and re-mount its
  # hook). Pass an explicit `id` when rendering several otherwise identical
  # anonymous components on one page.
  defp auto_id(prefix, seed) do
    {name, rest} =
      case seed do
        {name, rest} -> {name, rest}
        rest -> {nil, rest}
      end

    identity =
      rest
      |> Enum.filter(fn {key, _} ->
        key = to_string(key)
        String.starts_with?(key, "phx-") or key == "data-testid"
      end)
      |> Enum.map(fn {key, value} -> {to_string(key), value} end)
      |> Enum.sort()

    "#{prefix}-#{:erlang.phash2({prefix, name, identity})}"
  end

  # ---------------------------------------------------------------------------
  # Badge (static)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-badge>`: a count or a category. For a state, write `<void-state>`."
  attr :color, :string, default: nil

  attr :size, :string, default: nil
  attr :rest, :global
  slot :inner_block, required: true

  def badge(assigns) do
    ~H"""
    <void-badge color={@color} size={@size} {@rest}>
      {render_slot(@inner_block)}
    </void-badge>
    """
  end

  # ---------------------------------------------------------------------------
  # Button (interactive — void-click)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-button>` element."
  attr :id, :string, default: nil
  attr :variant, :string, default: nil
  attr :color, :string, default: nil
  attr :disabled, :boolean, default: false
  attr :type, :string, default: nil
  attr :size, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def button(assigns) do
    ~H"""
    <void-button
      id={@id || auto_id("void-button", @rest)}
      variant={@variant}
      color={@color}
      disabled={@disabled}
      type={@type}
      size={@size}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-click")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-button>
    """
  end

  # ---------------------------------------------------------------------------
  # Divider (static)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-divider>` separator."
  attr :label, :string, default: nil
  attr :orientation, :string, default: nil
  attr :rest, :global

  def divider(assigns) do
    ~H"""
    <void-divider label={@label} orientation={@orientation} {@rest} />
    """
  end

  # ---------------------------------------------------------------------------
  # Spinner (static)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-spinner>` loading indicator."
  attr :size, :string, default: nil
  attr :label, :string, default: nil
  attr :rest, :global

  def spinner(assigns) do
    ~H"""
    <void-spinner size={@size} label={@label} {@rest} />
    """
  end

  # ---------------------------------------------------------------------------
  # Skeleton (static)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-skeleton>` placeholder."
  attr :shape, :string, default: nil
  attr :rest, :global

  def skeleton(assigns) do
    ~H"""
    <void-skeleton shape={@shape} {@rest} />
    """
  end

  # ---------------------------------------------------------------------------
  # StatusDot (static)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-status-dot>` indicator.

  `status_label` is the word a screen reader says for the state, in place of "Online", "Away" or "Offline".
  """
  attr :status, :string, default: nil
  attr :status_label, :string, default: nil
  attr :rest, :global

  def status_dot(assigns) do
    ~H"""
    <void-status-dot status={@status} status-label={@status_label} {@rest} />
    """
  end

  # ---------------------------------------------------------------------------
  # Switch (interactive — void-change)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-switch>` toggle."
  attr :id, :string, default: nil
  attr :checked, :boolean, default: false
  attr :disabled, :boolean, default: false
  attr :color, :string, default: nil
  attr :size, :string, default: nil
  attr :block, :boolean, default: false
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block

  def switch(assigns) do
    ~H"""
    <void-switch
      id={@id || auto_id("void-switch", @rest)}
      checked={@checked}
      disabled={@disabled}
      color={@color}
      size={@size}
      block={@block}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    >{render_slot(@inner_block)}</void-switch>
    """
  end

  # ---------------------------------------------------------------------------
  # Avatar (static)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-avatar>`: round for a person, `shape="square"` for a thing.

  `color="auto"` puts the initials on a fixed colour picked from `alt`, or from `initials` without one.
  `color_key` picks it from another text, such as the id of the user.
  `status` (`online`, `away` or `offline`) draws a dot at the corner and says the state after the name.
  `status_label` is the word said for that state, such as `working` for a program.
  """
  attr :src, :string, default: nil
  attr :alt, :string, default: nil
  attr :initials, :string, default: nil
  attr :size, :string, default: nil
  attr :shape, :string, default: nil
  attr :color, :string, default: nil
  attr :color_key, :any, default: nil
  attr :status, :string, default: nil
  attr :status_label, :string, default: nil
  attr :rest, :global

  def avatar(assigns) do
    ~H"""
    <void-avatar src={@src} alt={@alt} initials={@initials} size={@size} shape={@shape} color={@color} color-key={@color_key} status={@status} status-label={@status_label} {@rest} />
    """
  end

  # ---------------------------------------------------------------------------
  # Alert (interactive — void-close from its close part)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-alert>` message.

  Write its parts as children: an optional `<void-alert-title>`, the `<void-alert-description>`, an optional `<void-alert-actions>` (buttons or links, small by default) and an optional
  `<void-alert-close>` wrapping the one control that dismisses it, an
  empty `<button type="button" aria-label="Dismiss"></button>` in which the theme draws the x (without it the alert cannot be dismissed).
  With `events`, closing it pushes `void-close`.

  The theme draws a warning sign in a `warning`, `caution` or `error` alert; `hide_icon` leaves it out.
  """
  attr :id, :string, default: nil
  attr :color, :string, default: nil
  attr :variant, :string, default: nil

  attr :hide_icon, :boolean,
    default: false,
    doc: "draws no warning sign in a `warning`, `caution` or `error` alert"

  attr :close_on_right_click, :boolean,
    default: false,
    doc: "a right-click on the alert closes it; needs a `<void-alert-close>`"

  attr :close_on_swipe, :boolean,
    default: false,
    doc: "a touch swipe to the left or right closes the alert; needs a `<void-alert-close>`"

  attr :close_on_two_finger_tap, :boolean,
    default: false,
    doc: "a tap with two fingers closes the alert; needs a `<void-alert-close>`"

  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def alert(assigns) do
    ~H"""
    <void-alert
      id={@id || auto_id("void-alert", @rest)}
      color={@color}
      variant={@variant}
      hide-icon={@hide_icon}
      close-on-right-click={@close_on_right_click}
      close-on-swipe={@close_on_swipe}
      close-on-two-finger-tap={@close_on_two_finger_tap}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-close")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-alert>
    """
  end

  # ---------------------------------------------------------------------------
  # Tag (interactive when removable — void-remove)
  # ---------------------------------------------------------------------------

  @doc ~S"""
  Renders a `<void-tag>` label.

  `color="auto"` gives it a fixed colour picked from its text, `color="neutral"` makes it grey, for a count such as "+2".
  `color_key` picks the colour from another text, such as the id of the tag.
  For a colour a person picked, write `style={"--void-tag-color: #{@tag.color}"}`.
  """
  attr :id, :string, default: nil
  attr :color, :string, default: nil
  attr :color_key, :any, default: nil
  attr :removable, :boolean, default: false
  attr :size, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def tag(assigns) do
    ~H"""
    <void-tag
      id={@id || auto_id("void-tag", @rest)}
      color={@color}
      color-key={@color_key}
      removable={@removable}
      size={@size}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-remove")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-tag>
    """
  end

  # ---------------------------------------------------------------------------
  # Progress (static)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-progress>` bar. `target` draws a target or pace mark on the same `0..max` scale as `value`.
  """
  attr :value, :integer, default: nil
  attr :max, :integer, default: nil
  attr :target, :any, default: nil
  attr :color, :string, default: nil
  attr :size, :string, default: nil
  attr :indeterminate, :boolean, default: false
  attr :rest, :global

  def progress(assigns) do
    ~H"""
    <void-progress
      value={@value}
      max={@max}
      color={@color}
      size={@size}
      indeterminate={@indeterminate}
      target={@target}
      {@rest}
    />
    """
  end

  # ---------------------------------------------------------------------------
  # Panel (static)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-panel>` container.

  Write its parts as children: an optional `<void-panel-header>` (holding a `<void-panel-title>`, which names the
  region, and an optional `<void-panel-description>`) and the `<void-panel-body>`.
  """
  attr :variant, :string, default: nil
  attr :rest, :global
  slot :inner_block, required: true

  def panel(assigns) do
    ~H"""
    <void-panel variant={@variant} {@rest}>
      {render_slot(@inner_block)}
    </void-panel>
    """
  end

  # ---------------------------------------------------------------------------
  # Input (interactive — void-input, void-change)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-input>` text field."
  attr :id, :string, default: nil
  attr :type, :string, default: nil
  attr :value, :string, default: nil
  attr :placeholder, :string, default: nil
  attr :disabled, :boolean, default: false
  attr :readonly, :boolean, default: false
  attr :required, :boolean, default: false
  attr :name, :string, default: nil
  attr :size, :string, default: nil
  attr :error, :string, default: nil
  attr :autocomplete, :string, default: nil
  attr :minlength, :integer, default: nil
  attr :maxlength, :integer, default: nil
  attr :pattern, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global, include: ~w(inputmode enterkeyhint autocapitalize autocorrect spellcheck)

  def input(assigns) do
    ~H"""
    <void-input
      id={@id || auto_id("void-input", {@name, @rest})}
      type={@type}
      value={@value}
      placeholder={@placeholder}
      disabled={@disabled}
      readonly={@readonly}
      required={@required}
      name={@name}
      size={@size}
      error={@error}
      autocomplete={@autocomplete}
      minlength={@minlength}
      maxlength={@maxlength}
      pattern={@pattern}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-input,void-change")}
      {@rest}
    />
    """
  end

  # ---------------------------------------------------------------------------
  # Textarea (interactive — void-input, void-change)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-textarea>` multi-line text field."
  attr :id, :string, default: nil
  attr :value, :string, default: nil
  attr :placeholder, :string, default: nil
  attr :disabled, :boolean, default: false
  attr :readonly, :boolean, default: false
  attr :required, :boolean, default: false
  attr :name, :string, default: nil
  attr :rows, :integer, default: nil
  attr :resize, :string, default: nil
  attr :autosize, :boolean, default: false
  attr :max_rows, :integer, default: nil
  attr :size, :string, default: nil
  attr :error, :string, default: nil
  attr :autocomplete, :string, default: nil
  attr :minlength, :integer, default: nil
  attr :maxlength, :integer, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global, include: ~w(inputmode enterkeyhint autocapitalize autocorrect spellcheck)

  def textarea(assigns) do
    ~H"""
    <void-textarea
      id={@id || auto_id("void-textarea", {@name, @rest})}
      value={@value}
      placeholder={@placeholder}
      disabled={@disabled}
      readonly={@readonly}
      required={@required}
      name={@name}
      rows={@rows}
      resize={@resize}
      autosize={@autosize}
      max-rows={@max_rows}
      size={@size}
      error={@error}
      autocomplete={@autocomplete}
      minlength={@minlength}
      maxlength={@maxlength}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-input,void-change")}
      {@rest}
    />
    """
  end

  # ---------------------------------------------------------------------------
  # Select (interactive — void-change)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-select>` around the native `<select>` you write inside it: the select carries
  `name`, `required`, `disabled` and the options, and is the form control (#52).

      <.select>
        <select name={@form[:plan].name}>
          <option value="" disabled selected hidden>Choose a plan</option>
          <option value="free">Free</option>
        </select>
      </.select>
  """
  attr :id, :string, default: nil
  attr :value, :string, default: nil, doc: "initial choice; without it the options' own selected decide"
  attr :size, :string, default: nil
  attr :error, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def select(assigns) do
    ~H"""
    <void-select
      id={@id || auto_id("void-select", @rest)}
      value={@value}
      size={@size}
      error={@error}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-select>
    """
  end

  # ---------------------------------------------------------------------------
  # Checkbox (interactive — void-change)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-checkbox>` toggle."
  attr :id, :string, default: nil
  attr :checked, :boolean, default: false
  attr :disabled, :boolean, default: false
  attr :indeterminate, :boolean, default: false
  attr :name, :string, default: nil
  attr :value, :string, default: nil
  attr :color, :string, default: nil
  attr :size, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block

  def checkbox(assigns) do
    ~H"""
    <void-checkbox
      id={@id || auto_id("void-checkbox", {@name, @rest})}
      checked={@checked}
      disabled={@disabled}
      indeterminate={@indeterminate}
      name={@name}
      value={@value}
      color={@color}
      size={@size}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-checkbox>
    """
  end

  # ---------------------------------------------------------------------------
  # Radio (interactive — void-change)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-radio>` button."
  attr :id, :string, default: nil
  attr :checked, :boolean, default: false
  attr :disabled, :boolean, default: false
  attr :name, :string, default: nil
  attr :value, :string, default: nil
  attr :color, :string, default: nil
  attr :size, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block

  def radio(assigns) do
    ~H"""
    <void-radio
      id={@id || auto_id("void-radio", {@name, @rest})}
      checked={@checked}
      disabled={@disabled}
      name={@name}
      value={@value}
      color={@color}
      size={@size}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-radio>
    """
  end

  # ---------------------------------------------------------------------------
  # RadioGroup (interactive — void-change)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-radio-group>` container."
  attr :id, :string, default: nil
  attr :label, :string, default: nil
  attr :value, :string, default: nil
  attr :name, :string, default: nil
  attr :orientation, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def radio_group(assigns) do
    ~H"""
    <void-radio-group
      id={@id || auto_id("void-radio-group", {@name, @rest})}
      label={@label}
      value={@value}
      name={@name}
      orientation={@orientation}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-radio-group>
    """
  end

  # ---------------------------------------------------------------------------
  # Field (wraps interactive children)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-field>` form field wrapper.

  An optional `<void-field-helper>` after the control holds helper text: plain text, inline code, a link or a live
  preview. It describes the control and is hidden while there is an `error`.

      <.field label="Host name">
        <.input name="host" />
        <void-field-helper>Lower case, such as <code>web-1</code>.</void-field-helper>
      </.field>
  """
  attr :label, :string, default: nil
  attr :error, :string, default: nil
  attr :required, :boolean, default: false
  attr :rest, :global
  slot :inner_block, required: true

  def field(assigns) do
    ~H"""
    <void-field
      label={@label}
      error={@error}
      required={@required}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-field>
    """
  end

  # ---------------------------------------------------------------------------
  # Option (static — child of multiselect/combobox)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-option>` inside `<void-combobox-content>` or `<void-multiselect-content>`. Beside its label it may hold a `<void-option-start>` (an icon or an emoji) first and a `<void-option-description>` (a quiet second text) last."
  attr :value, :string, required: true
  attr :selected, :boolean, default: false
  attr :disabled, :boolean, default: false
  attr :label, :string, default: nil, doc: "text shown once chosen, when the content is more than plain text"
  attr :rest, :global
  slot :inner_block, required: true

  def option(assigns) do
    ~H"""
    <void-option value={@value} selected={@selected} disabled={@disabled} label={@label} {@rest}>
      {render_slot(@inner_block)}
    </void-option>
    """
  end

  # ---------------------------------------------------------------------------
  # OptionGroup (static — child of multiselect/combobox)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-option-group>`: options under a heading, inside `<void-combobox-content>` or
  `<void-multiselect-content>`. Write the heading as the first child, `<void-option-group-label>`, then the
  `<.option>`s. Grouped and ungrouped options can be mixed; groups do not nest.

      <.combobox name="model">
        <void-combobox-content>
          <.option_group>
            <void-option-group-label>Curated</void-option-group-label>
            <.option value="a">A</.option>
          </.option_group>
        </void-combobox-content>
      </.combobox>
  """
  attr :rest, :global
  slot :inner_block, required: true

  def option_group(assigns) do
    ~H"""
    <void-option-group {@rest}>
      {render_slot(@inner_block)}
    </void-option-group>
    """
  end

  # ---------------------------------------------------------------------------
  # Multiselect (interactive — void-change)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-multiselect>` multi-value dropdown: a `<void-multiselect-content>` child holds the `<.option>`s."
  attr :id, :string, default: nil
  attr :placeholder, :string, default: nil
  attr :disabled, :boolean, default: false
  attr :size, :string, default: nil
  attr :error, :string, default: nil
  attr :name, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def multiselect(assigns) do
    ~H"""
    <void-multiselect
      id={@id || auto_id("void-multiselect", {@name, @rest})}
      placeholder={@placeholder}
      disabled={@disabled}
      size={@size}
      error={@error}
      name={@name}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-multiselect>
    """
  end

  # ---------------------------------------------------------------------------
  # Dialog (interactive — void-close)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-dialog>` modal (a native `<dialog>` opened with `showModal()`).

  Write its parts as children: `<void-dialog-title>` (required: it names the dialog),
  `<void-dialog-description>`, `<void-dialog-body>` and `<void-dialog-actions>`, in that order.

  In a narrow window (up to 30rem, as on a phone) the actions are full width and below each other, in
  the order written: write the main button last. `orientation="vertical"` on `<void-dialog-actions>` does the same at any width.

  Pushes `void-close` with `%{"reason" => reason}` (`escape`, `outside`, `close-button`, `form`,
  `api`, ...). Render `open={false}` to close it from the server; a dialog the user opened stays
  open through re-renders that keep `open={false}` unchanged.
  """
  attr :id, :string, default: nil
  attr :open, :boolean, default: false
  attr :size, :string, default: nil
  attr :hide_close, :boolean, default: false
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def dialog(assigns) do
    ~H"""
    <void-dialog
      id={@id || auto_id("void-dialog", @rest)}
      open={@open}
      size={@size}
      hide-close={@hide_close}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-close")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-dialog>
    """
  end

  # ---------------------------------------------------------------------------
  # Tabs (interactive — void-change)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-tabs>` tab container.

  Write its parts as children: a `<void-tabs-list>` holding one `<void-tabs-trigger>`
  per tab (with a `value`), then one `<void-tabs-content>` per panel with the same `value`.
  """
  attr :id, :string, default: nil
  attr :value, :string, default: nil
  attr :variant, :string, default: nil, values: [nil, "folder", "strip", "enclosed", "underline", "segmented"]
  attr :size, :string, default: nil
  attr :activation, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def tabs(assigns) do
    ~H"""
    <void-tabs
      id={@id || auto_id("void-tabs", @rest)}
      value={@value}
      variant={@variant}
      size={@size}
      activation={@activation}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-tabs>
    """
  end

  # ---------------------------------------------------------------------------
  # Accordion (static — parent container)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-accordion>` container."
  attr :multiple, :boolean, default: false
  attr :rest, :global
  slot :inner_block, required: true

  def accordion(assigns) do
    ~H"""
    <void-accordion multiple={@multiple} {@rest}>
      {render_slot(@inner_block)}
    </void-accordion>
    """
  end

  # ---------------------------------------------------------------------------
  # AccordionItem (interactive — void-open, void-close)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-accordion-item>` collapsible section.

  Write its parts as children: `<void-accordion-trigger>` (the heading text) and
  `<void-accordion-content>`.
  """
  attr :id, :string, default: nil
  attr :open, :boolean, default: false
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def accordion_item(assigns) do
    ~H"""
    <void-accordion-item
      id={@id || auto_id("void-accordion-item", @rest)}
      open={@open}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-open,void-close")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-accordion-item>
    """
  end

  # ---------------------------------------------------------------------------
  # Breadcrumbs (static)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-breadcrumbs>` navigation trail. Write one `<void-breadcrumbs-list>` and, in it, one
  `<void-breadcrumbs-item>` per crumb (a link, or text for the page you are on), and put `aria-current="page"`
  on the current one. The component gives the list and the items their list roles.
  """
  attr :separator, :string, default: nil
  attr :landmark, :string, default: nil, doc: "`\"none\"` renders a named group instead of a navigation landmark"
  attr :rest, :global
  slot :inner_block, required: true

  def breadcrumbs(assigns) do
    ~H"""
    <void-breadcrumbs separator={@separator} landmark={@landmark} {@rest}>
      {render_slot(@inner_block)}
    </void-breadcrumbs>
    """
  end

  # ---------------------------------------------------------------------------
  # List (interactive — void-change, when its rows can be selected)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-list>` container.

  To let people select several rows, put each row's `<.avatar>` inside a `<.checkbox value={id} aria-label="Select …">`,
  and point `selection_bar` at the id of a hidden `<.toolbar>`. `void-change` then carries the values of the checked rows.
  """
  attr :id, :string, default: nil
  attr :dividers, :boolean, default: false
  attr :selecting, :boolean, default: false, doc: "The user is selecting rows; the list also sets it itself"
  attr :selection_bar, :string, default: nil, doc: "The id of the bar shown while selecting"
  attr :total_rows, :integer, default: nil, doc: "How many rows there are, when the list holds only some of them"
  attr :all_selected, :boolean, default: false
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def list(assigns) do
    ~H"""
    <void-list
      id={if @events, do: @id || auto_id("void-list", @rest), else: @id}
      dividers={@dividers}
      selecting={@selecting}
      selection-bar={@selection_bar}
      total-rows={@total_rows}
      all-selected={@all_selected}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-list>
    """
  end

  # ---------------------------------------------------------------------------
  # ListItem (static)
  # ---------------------------------------------------------------------------

  @doc ~S"""
  Renders a `<void-list-item>` element.

  Actions of the row go last in it, each a button in a part you write as a tag. A finger slides the row to press it,
  and with a mouse or the keyboard the same button shows at the end of the row:

      <.list_item id={"mail-#{mail.id}"}>
        <.link navigate={~p"/mail/#{mail.id}"}>{mail.subject}</.link>
        <void-list-item-meta>{mail.time}</void-list-item-meta>
        <void-list-item-action side="start" color="success">
          <button type="button" phx-click="archive" phx-value-id={mail.id}>Archive</button>
        </void-list-item-action>
        <void-list-item-action side="end" color="error">
          <button type="button" phx-click="delete" phx-value-id={mail.id}>Delete</button>
        </void-list-item-action>
      </.list_item>
  """
  attr :selected, :boolean, default: false
  attr :disabled, :boolean, default: false
  attr :interactive, :boolean, default: false
  attr :rest, :global
  slot :inner_block, required: true

  def list_item(assigns) do
    ~H"""
    <void-list-item
      selected={@selected}
      disabled={@disabled}
      interactive={@interactive}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-list-item>
    """
  end

  # ---------------------------------------------------------------------------
  # Toast (interactive — void-close)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-toast>` notification.

  Write its parts as children: an optional `<void-toast-title>`, the `<void-toast-description>`, an optional
  `<void-toast-actions>` and an optional `<void-toast-close>` wrapping the one control that dismisses it, an
  empty `<button type="button" aria-label="Dismiss"></button>` in which the theme draws the x (without it the toast has no close button).
  """
  attr :id, :string, default: nil
  attr :color, :string, default: nil
  attr :duration, :integer, default: nil

  attr :close_on_right_click, :boolean,
    default: false,
    doc: "a right-click on the toast closes it; needs a `<void-toast-close>`"

  attr :close_on_swipe, :boolean,
    default: false,
    doc: "a touch swipe to the left or right closes the toast; needs a `<void-toast-close>`"

  attr :close_on_two_finger_tap, :boolean,
    default: false,
    doc: "a tap with two fingers closes the toast; needs a `<void-toast-close>`"

  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def toast(assigns) do
    ~H"""
    <void-toast
      id={@id || auto_id("void-toast", @rest)}
      color={@color}
      duration={@duration}
      close-on-right-click={@close_on_right_click}
      close-on-swipe={@close_on_swipe}
      close-on-two-finger-tap={@close_on_two_finger_tap}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-close")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-toast>
    """
  end

  # ---------------------------------------------------------------------------
  # ToastContainer (static — programmatic)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-toast-container>` positioning wrapper."
  attr :placement, :string, default: nil

  attr :rest, :global
  slot :inner_block

  def toast_container(assigns) do
    ~H"""
    <void-toast-container placement={@placement} {@rest}>
      {render_slot(@inner_block)}
    </void-toast-container>
    """
  end

  # ---------------------------------------------------------------------------
  # Stepper (static)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-stepper>` progress indicator."
  attr :value, :integer, default: nil

  attr :steps, :any,
    default: nil,
    doc: "the names: a list, or a string with commas between them (names that hold a comma need the list)"

  attr :variant, :string,
    default: nil,
    values: [nil, "default", "bar"],
    doc: "`bar` draws a flat bar per step with its name below, instead of numbered circles"

  attr :rest, :global

  def stepper(assigns) do
    ~H"""
    <void-stepper value={@value} steps={chart_json(@steps)} variant={@variant} {@rest} />
    """
  end

  # ---------------------------------------------------------------------------
  # Drawer (interactive — void-close)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-drawer>` slide-out panel (modal, like `dialog/1`); pushes `void-close` with its `reason`. Takes the same parts as `dialog/1` (`<void-drawer-title>`, ...).

  In a narrow window (up to 30rem, as on a phone) the actions are full width and below each other, in
  the order written: write the main button last. `orientation="vertical"` on `<void-drawer-actions>` does the same at any width.
  """
  attr :id, :string, default: nil
  attr :open, :boolean, default: false
  attr :side, :string, default: nil
  attr :size, :string, default: nil
  attr :hide_close, :boolean, default: false
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def drawer(assigns) do
    ~H"""
    <void-drawer
      id={@id || auto_id("void-drawer", @rest)}
      open={@open}
      side={@side}
      size={@size}
      hide-close={@hide_close}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-close")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-drawer>
    """
  end

  # ---------------------------------------------------------------------------
  # Card (static)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-card>` container.

  Write its parts as children: `<void-card-header>` (with `<void-card-title>` and
  `<void-card-description>`), `<void-card-body>` and `<void-card-footer>`.
  """
  attr :variant, :string, default: nil
  attr :padding, :string, default: nil
  attr :rest, :global
  slot :inner_block, required: true

  def card(assigns) do
    ~H"""
    <void-card variant={@variant} padding={@padding} {@rest}>
      {render_slot(@inner_block)}
    </void-card>
    """
  end

  # ---------------------------------------------------------------------------
  # Popover (interactive — void-close)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-popover>` floating panel: `<void-popover-trigger>` (wrapping one button) and `<void-popover-content>` children."
  attr :id, :string, default: nil
  attr :open, :boolean, default: false
  attr :side, :string, default: nil, doc: "top, bottom, left or right (flips when there is no room)"
  attr :align, :string, default: nil, doc: "start, center or end"
  attr :trigger, :string, default: nil
  attr :close_on_select, :boolean, default: false
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def popover(assigns) do
    ~H"""
    <void-popover
      id={@id || auto_id("void-popover", @rest)}
      open={@open}
      side={@side}
      align={@align}
      trigger={@trigger}
      close-on-select={@close_on_select}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-close")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-popover>
    """
  end

  # ---------------------------------------------------------------------------
  # Tooltip (static — hover-based, no server events)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-tooltip>` hover tip: `<void-tooltip-trigger>` (wrapping the described element) and `<void-tooltip-content>` (the hint)."
  attr :side, :string, default: nil
  attr :align, :string, default: nil, doc: "start, center or end"
  attr :delay, :integer, default: nil
  attr :rest, :global
  slot :inner_block, required: true

  def tooltip(assigns) do
    ~H"""
    <void-tooltip side={@side} align={@align} delay={@delay} {@rest}>
      {render_slot(@inner_block)}
    </void-tooltip>
    """
  end

  # ---------------------------------------------------------------------------
  # Banner (static)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-banner>` announcement.

  Write its parts as children: an optional `<void-banner-title>`, the `<void-banner-description>`, an optional
  `<void-banner-actions>` and an optional `<void-banner-close>` wrapping the one control that dismisses it, an
  empty `<button type="button" aria-label="Dismiss"></button>` in which the theme draws the x (without it the banner cannot be dismissed).
  """
  attr :color, :string, default: nil
  attr :variant, :string, default: nil

  attr :close_on_right_click, :boolean,
    default: false,
    doc: "a right-click on the banner closes it; needs a `<void-banner-close>`"

  attr :close_on_swipe, :boolean,
    default: false,
    doc: "a touch swipe to the left or right closes the banner; needs a `<void-banner-close>`"

  attr :close_on_two_finger_tap, :boolean,
    default: false,
    doc: "a tap with two fingers closes the banner; needs a `<void-banner-close>`"

  attr :rest, :global
  slot :inner_block, required: true

  def banner(assigns) do
    ~H"""
    <void-banner
      color={@color}
      variant={@variant}
      close-on-right-click={@close_on_right_click}
      close-on-swipe={@close_on_swipe}
      close-on-two-finger-tap={@close_on_two_finger_tap}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-banner>
    """
  end

  # ---------------------------------------------------------------------------
  # ScrollArea (static)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-scroll-area>` scrollable container."
  attr :max_height, :string, default: nil
  attr :orientation, :string, default: nil
  attr :rest, :global
  slot :inner_block, required: true

  def scroll_area(assigns) do
    ~H"""
    <void-scroll-area max-height={@max_height} orientation={@orientation} {@rest}>
      {render_slot(@inner_block)}
    </void-scroll-area>
    """
  end

  # ---------------------------------------------------------------------------
  # Table (static)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-table>` around a native `<table>`.

  `stack` stacks each row into label and value pairs while the table's container is narrow:
  `stack={true}` uses the theme's breakpoint, a CSS length (`stack="48rem"`) sets this table's,
  `stack="always"` stacks at every width. Put `data-stack="title"`, `"select"`, `"actions"` or
  `"hide"` on a header cell to set the role of its column in the stacked block. The label of each
  value is the header text; nothing is repeated on the cells.

  `scrollable` makes the table a horizontal scroll region that is focusable and labelled while it
  overflows (`label`, else the `<caption>`); `max_height` adds vertical scrolling for
  `sticky_header`, and `sticky_column` keeps the first column in view. `inset` is for a table
  inside a card or panel.

  ## Sorting, filtering and selection

  Mark header cells with `data-sort` and rows with `data-value`, and the table sorts, filters
  (`filter`, `filter_columns`) and selects (`selectable`, `value`) in the browser. For a table the
  server drives, pass `manual`: the table never reorders or hides a row, it pushes `void-sort`,
  `void-filter` and `void-change` through `events` (the payload is in `"detail"`) and you render
  `sort`, `sort_direction`, `filter`, `value` and the rows. `value` is a list of row values.
  `total_rows` and `all_selected` support "select all N rows" across pages.
  """
  attr :id, :string, default: nil
  attr :sort, :string, default: nil, doc: "key of the sorted column (`data-key` of its header, else its position)"
  attr :sort_direction, :string, default: nil, values: [nil, "ascending", "descending"]
  attr :filter, :string, default: nil
  attr :filter_columns, :string, default: nil
  attr :selectable, :any, default: nil, doc: "`true` for many rows, `\"single\"` for one"
  attr :manual, :boolean, default: false
  attr :value, :any, default: nil, doc: "the selected row values, a list (or its JSON)"
  attr :name, :string, default: nil
  attr :total_rows, :integer, default: nil
  attr :all_selected, :boolean, default: false
  attr :events, :any, default: nil, doc: @events_doc
  attr :striped, :boolean, default: false
  attr :hoverable, :boolean, default: false
  attr :compact, :boolean, default: false
  attr :bordered, :boolean, default: false
  attr :inset, :boolean, default: false
  attr :stack, :any, default: nil, doc: "`true`, a CSS length or `\"always\"`"
  attr :scrollable, :boolean, default: false
  attr :sticky_header, :boolean, default: false
  attr :sticky_column, :boolean, default: false
  attr :max_height, :string, default: nil
  attr :label, :string, default: nil
  attr :rest, :global
  slot :inner_block, required: true

  def table(assigns) do
    ~H"""
    <void-table
      id={if @events, do: @id || auto_id("void-table", {@name, @rest}), else: @id}
      sort={@sort}
      sort-direction={@sort_direction}
      filter={@filter}
      filter-columns={@filter_columns}
      selectable={@selectable}
      manual={@manual}
      value={chart_json(@value)}
      name={@name}
      total-rows={@total_rows}
      all-selected={@all_selected}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-sort,void-filter,void-change")}
      striped={@striped}
      hoverable={@hoverable}
      compact={@compact}
      bordered={@bordered}
      inset={@inset}
      stack={@stack}
      scrollable={@scrollable}
      sticky-header={@sticky_header}
      sticky-column={@sticky_column}
      max-height={@max_height}
      label={@label}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-table>
    """
  end

  # ---------------------------------------------------------------------------
  # Pagination (interactive — void-change)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-pagination>` page navigator.

  With `total_items` and `page_size` it writes the range of the current page as a caption
  ("26–50 of 340") and derives the number of pages; an explicit `total` wins.
  """
  attr :id, :string, default: nil
  attr :total, :integer, default: nil
  attr :total_items, :integer, default: nil, doc: "items across all pages; with `page_size`, writes the range caption"
  attr :page_size, :integer, default: nil, doc: "items on one page; with `total_items`, writes the range caption"
  attr :value, :integer, default: nil
  attr :siblings, :integer, default: nil
  attr :size, :string, default: nil
  attr :landmark, :string, default: nil, doc: "`\"none\"` renders a named group instead of a navigation landmark"
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global

  def pagination(assigns) do
    ~H"""
    <void-pagination
      id={@id || auto_id("void-pagination", @rest)}
      total={@total}
      total-items={@total_items}
      page-size={@page_size}
      value={@value}
      siblings={@siblings}
      size={@size}
      landmark={@landmark}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    />
    """
  end

  # ---------------------------------------------------------------------------
  # ErrorFallback (static)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-error-fallback>` error display.

  With no children the component writes its built-in default from `heading`, `message`, `retryable` and
  `retry_label`. Write parts as children (`<void-error-fallback-title>`, `<void-error-fallback-description>`,
  `<void-error-fallback-actions>`) and they replace the default, and those attributes no longer apply.
  """
  attr :heading, :string, default: nil
  attr :message, :string, default: nil
  attr :retryable, :boolean, default: false
  attr :retry_label, :string, default: nil
  attr :hide_icon, :boolean, default: false
  attr :rest, :global
  slot :inner_block

  def error_fallback(assigns) do
    ~H"""
    <void-error-fallback
      heading={@heading}
      message={@message}
      retryable={@retryable}
      retry-label={@retry_label}
      hide-icon={@hide_icon}
      {@rest}
    >{render_slot(@inner_block)}</void-error-fallback>
    """
  end

  # ---------------------------------------------------------------------------
  # CheckboxGroup (interactive — void-change)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-checkbox-group>` container."
  attr :id, :string, default: nil
  attr :label, :string, default: nil
  attr :orientation, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def checkbox_group(assigns) do
    ~H"""
    <void-checkbox-group
      id={@id || auto_id("void-checkbox-group", @rest)}
      label={@label}
      orientation={@orientation}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-checkbox-group>
    """
  end

  # ---------------------------------------------------------------------------
  # Combobox (interactive — void-change)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-combobox>` searchable dropdown: a `<void-combobox-content>` child holds the `<.option>`s. With `allow_custom`, typed text that matches no option is the value. With `manual`, nothing is listed until the user types: answer `void-input` with the options, and set `loading` until they are there. With `select_only`, the user chooses without typing. A `<void-combobox-start>` before the content part holds one control at the start of the field."
  attr :id, :string, default: nil
  attr :value, :string, default: nil
  attr :placeholder, :string, default: nil
  attr :disabled, :boolean, default: false
  attr :allow_custom, :boolean, default: false, doc: "Accept typed text that matches no option as the value, in the case it was typed (`void-input` per keystroke, `void-change` on commit)."
  attr :manual, :boolean, default: false, doc: "The application supplies the options for the typed text (`void-input` per keystroke), listed unfiltered; nothing is listed before the user types."
  attr :loading, :boolean, default: false, doc: "With `manual`: the options for the typed text are on their way."
  attr :select_only, :boolean, default: false, doc: "Choose from the list without typing: a phone opens no keyboard, and a letter jumps to an option. Not with `allow_custom` or `manual`."
  attr :clearable, :boolean, default: false, doc: "Show a button that empties the value (`void-change` with `\"\"`) while there is one."
  attr :show_arrow, :boolean, default: false, doc: "Draw the arrow that opens and closes the list, on a combobox without a start part, `clearable` or `select_only` (those have it)."
  attr :size, :string, default: nil
  attr :error, :string, default: nil
  attr :name, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def combobox(assigns) do
    ~H"""
    <void-combobox
      id={@id || auto_id("void-combobox", {@name, @rest})}
      value={@value}
      placeholder={@placeholder}
      disabled={@disabled}
      allow-custom={@allow_custom}
      manual={@manual}
      loading={@loading}
      select-only={@select_only}
      clearable={@clearable}
      show-arrow={@show_arrow}
      size={@size}
      error={@error}
      name={@name}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, if(@allow_custom or @manual, do: "void-input,void-change", else: "void-change"))}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-combobox>
    """
  end

  # ---------------------------------------------------------------------------
  # Slider (interactive — void-input, void-change)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-slider>` range input."
  attr :id, :string, default: nil
  attr :value, :integer, default: nil
  attr :min, :integer, default: nil
  attr :max, :integer, default: nil
  attr :step, :integer, default: nil
  attr :disabled, :boolean, default: false
  attr :name, :string, default: nil
  attr :show_value, :boolean, default: false
  attr :size, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global

  def slider(assigns) do
    ~H"""
    <void-slider
      id={@id || auto_id("void-slider", {@name, @rest})}
      value={@value}
      min={@min}
      max={@max}
      step={@step}
      disabled={@disabled}
      name={@name}
      show-value={@show_value}
      size={@size}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-input,void-change")}
      {@rest}
    />
    """
  end

  # ---------------------------------------------------------------------------
  # FileUpload (interactive — void-change)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-file-upload>` drop zone."
  attr :id, :string, default: nil
  attr :accept, :string, default: nil
  attr :multiple, :boolean, default: false
  attr :disabled, :boolean, default: false
  attr :max_size, :integer, default: nil
  attr :max_files, :integer, default: nil
  attr :error, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global

  def file_upload(assigns) do
    ~H"""
    <void-file-upload
      id={@id || auto_id("void-file-upload", @rest)}
      accept={@accept}
      multiple={@multiple}
      disabled={@disabled}
      max-size={@max_size}
      max-files={@max_files}
      error={@error}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    />
    """
  end

  # ---------------------------------------------------------------------------
  # Dropzone, AttachmentTray, FileChip
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-dropzone>` around any content. Wrap one button in `<void-dropzone-trigger>` inside it.

  The files arrive in the browser, in the `void-files` event (`detail.files`): a `File` cannot be sent as an event
  payload, so hand them to a LiveView upload in a hook of your own with
  `this.upload("attachments", event.detail.files)`.
  """
  attr :id, :string, default: nil
  attr :accept, :string, default: nil
  attr :max_size, :integer, default: nil
  attr :max_files, :integer, default: nil
  attr :multiple, :boolean, default: false
  attr :paste, :boolean, default: false
  attr :disabled, :boolean, default: false
  attr :rest, :global
  slot :inner_block, required: true

  def dropzone(assigns) do
    ~H"""
    <void-dropzone
      id={@id}
      accept={@accept}
      max-size={@max_size}
      max-files={@max_files}
      multiple={@multiple}
      paste={@paste}
      disabled={@disabled}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-dropzone>
    """
  end

  @doc "Renders a `<void-attachment-tray>`, the row of `<.file_chip>`s being attached. With `events`, the chips' `void-remove` and `void-retry` arrive from it."
  attr :id, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block

  def attachment_tray(assigns) do
    ~H"""
    <void-attachment-tray
      id={@id || (@events && auto_id("void-attachment-tray", @rest))}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-remove,void-retry")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-attachment-tray>
    """
  end

  @doc """
  Renders a `<void-file-chip>`: one file, being attached or sent.

  `progress` is 0 to 100 while uploading, `""` while the amount is unknown and `nil` otherwise; `progress_text` is
  shown in place of the percentage meanwhile. `error` marks the upload as failed.

  An optional `<void-file-chip-actions>` as its child holds your own controls, such as a button that opens a
  `<.dropdown_menu>`. They stand in the chip before the remove button, and pressing them does not download the file.
  """
  attr :id, :string, default: nil
  attr :value, :string, default: nil
  attr :name, :string, required: true
  attr :bytes, :integer, default: nil
  attr :type, :string, default: nil
  attr :thumbnail, :string, default: nil
  attr :progress, :any, default: nil
  attr :progress_text, :string, default: nil
  attr :error, :string, default: nil
  attr :hide_retry, :boolean, default: false
  attr :removable, :boolean, default: false
  attr :href, :string, default: nil
  attr :expires, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block

  def file_chip(assigns) do
    ~H"""
    <void-file-chip
      id={@id || (@events && auto_id("void-file-chip", @rest))}
      value={@value}
      name={@name}
      bytes={@bytes}
      type={@type}
      thumbnail={@thumbnail}
      progress={@progress}
      progress-text={@progress_text}
      error={@error}
      hide-retry={@hide_retry}
      removable={@removable}
      href={@href}
      expires={@expires}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-remove,void-retry,void-expire")}
      {@rest}
    >{render_slot(@inner_block)}</void-file-chip>
    """
  end

  @doc """
  Renders a `<void-image>`: a frame around the `<img>` written inside it.

  `lightbox` opens the image large when it is pressed; images with the same `lightbox_group` open as one gallery,
  together with any `<.lightbox>` of that group.
  `download_src` is the address of the lightbox's Download link when it is not the image's `src`; its server must
  answer with `Content-Disposition: attachment`. With `events`, `void-expire` asks for a fresh `src`
  (`%{"reason" => "error" | "expires", "src" => ...}`), and a fresh `download_src` if that is signed too.

  The `:header` and `:caption` slots are what the lightbox shows above and below the picture; on the page they are
  never visible. They may change while the lightbox is open, and `phx-click` and the other bindings work in them.

      <.image lightbox_group={@message.id} expires={@file.expires} events>
        <img src={@file.url} width={@file.width} height={@file.height} alt={@file.name} loading="lazy" />
        <:header>{@message.sender} <time datetime={@message.sent_at}>{@message.time}</time></:header>
        <:caption>{@message.text}</:caption>
      </.image>
  """
  attr :id, :string, default: nil
  attr :lightbox, :boolean, default: false
  attr :lightbox_group, :string, default: nil
  attr :expires, :string, default: nil
  attr :download_src, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global, include: ~w(open)
  slot :inner_block, required: true
  slot :header, doc: "what the lightbox shows above the picture (`<void-image-header>`)"
  slot :caption, doc: "what the lightbox shows below the picture (`<void-image-caption>`)"

  def image(assigns) do
    ~H"""
    <void-image
      id={@id || (@events && auto_id("void-image", @rest))}
      lightbox={@lightbox}
      lightbox-group={@lightbox_group}
      expires={@expires}
      download-src={@download_src}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-expire")}
      {@rest}
    >
      {render_slot(@inner_block)}
      <void-image-header :if={@header != []}>{render_slot(@header)}</void-image-header>
      <void-image-caption :if={@caption != []}>{render_slot(@caption)}</void-image-caption>
    </void-image>
    """
  end

  @doc """
  Renders a `<void-lightbox>`: the lightbox of `<.image>` around content the application supplies (a PDF view, a
  document), opened by the button in the `:trigger` slot.

  Elements with the same `lightbox_group` (images too) open as one gallery. The `:content` slot is the large view:
  never shown on the page, and kept alive while the lightbox shows, hides or browses past it (an iframe in it is not
  loaded again where the browser has `Element.moveBefore`). `label` names it when there is no `:header`.
  `download_src` adds a Download link. With `events`, `void-show` and `void-hide` tell the server when the content is
  on show (`%{"reason" => "browse" | ...}`), to load it only then; `active` is on `<void-lightbox-content>` meanwhile.

      <.lightbox lightbox_group={@message.id} label={@file.name} download_src={@file.url} events>
        <:trigger><button type="button">{@file.name}</button></:trigger>
        <:header>{@message.sender}</:header>
        <:content><iframe src={@file.url} title={@file.name}></iframe></:content>
        <:caption>{@message.text}</:caption>
      </.lightbox>
  """
  attr :id, :string, default: nil
  attr :label, :string, default: nil
  attr :lightbox_group, :string, default: nil
  attr :download_src, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global, include: ~w(open)
  slot :trigger, required: true, doc: "the one button that opens the lightbox (`<void-lightbox-trigger>`)"
  slot :header, doc: "what the lightbox shows above the content (`<void-lightbox-header>`)"
  slot :content, required: true, doc: "the large view (`<void-lightbox-content>`), shown only in the lightbox"
  slot :caption, doc: "what the lightbox shows below the content (`<void-lightbox-caption>`)"

  def lightbox(assigns) do
    ~H"""
    <void-lightbox
      id={@id || (@events && auto_id("void-lightbox", @rest))}
      label={@label}
      lightbox-group={@lightbox_group}
      download-src={@download_src}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-show,void-hide")}
      {@rest}
    >
      <void-lightbox-trigger>{render_slot(@trigger)}</void-lightbox-trigger>
      <void-lightbox-header :if={@header != []}>{render_slot(@header)}</void-lightbox-header>
      <void-lightbox-content>{render_slot(@content)}</void-lightbox-content>
      <void-lightbox-caption :if={@caption != []}>{render_slot(@caption)}</void-lightbox-caption>
    </void-lightbox>
    """
  end

  @doc """
  Renders a `<void-player>`: a frame around the `<audio controls>` or `<video controls>` written inside it.

  A new `src` on the media element goes on from the same position, playing or paused as it was. For a different
  recording give the component another `id`. With `events`, `void-expire` asks for a fresh `src`
  (`%{"reason" => "error" | "expires", "src" => ...}`). Left Arrow and Right Arrow seek by `seek_step` seconds
  (5 by default; `0` leaves the arrows to the browser).

      <.player id={@file.id} expires={@file.expires} events>
        <video controls src={@file.url} width="1280" height="720" preload="metadata"></video>
      </.player>

  `lightbox` gives a `<video>` a button at its top end that shows it large in the lightbox of `<.image>`; players
  with the same `lightbox_group` open as one gallery, with any `<.image>` and `<.lightbox>` of that group. The video
  pauses when the lightbox browses away from it or closes. `label` names the video; `download_src` is the address of
  the lightbox's Download link when it is not the video's `src`. The `:header` and `:caption` slots are what the
  lightbox shows above and below the video; on the page they are never visible.

      <.player id={@file.id} lightbox_group={@message.id} label={@file.name} events>
        <video controls src={@file.url} width="1920" height="1080" preload="metadata"></video>
        <:header>{@message.sender}</:header>
        <:caption>{@message.text}</:caption>
      </.player>

  `fullscreen="lightbox"` makes the browser's full screen of the video open the lightbox instead, on devices with
  hover (touch devices keep the native one). `media_session` lets the media keys and the operating system's media
  controls act on the player while it plays, and hands the page's Media Session back when nothing plays.
  """
  attr :id, :string, default: nil
  attr :expires, :string, default: nil
  attr :fullscreen, :string, default: nil, values: [nil, "native", "lightbox"], doc: "`lightbox`: the browser's full screen of the video opens the lightbox (on devices with hover)"
  attr :media_session, :boolean, default: false, doc: "take part in the page's Media Session while playing"
  attr :seek_step, :any, default: nil, doc: "seconds that Left Arrow and Right Arrow seek (5 by default)"
  attr :lightbox, :boolean, default: false
  attr :lightbox_group, :string, default: nil
  attr :label, :string, default: nil
  attr :download_src, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global, include: ~w(open)
  slot :inner_block, required: true
  slot :header, doc: "what the lightbox shows above the video (`<void-player-header>`)"
  slot :caption, doc: "what the lightbox shows below the video (`<void-player-caption>`)"

  def player(assigns) do
    ~H"""
    <void-player
      id={@id || (@events && auto_id("void-player", @rest))}
      expires={@expires}
      seek-step={@seek_step}
      lightbox={@lightbox}
      lightbox-group={@lightbox_group}
      label={@label}
      download-src={@download_src}
      fullscreen={@fullscreen}
      media-session={@media_session}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-expire")}
      {@rest}
    >
      {render_slot(@inner_block)}
      <void-player-header :if={@header != []}>{render_slot(@header)}</void-player-header>
      <void-player-caption :if={@caption != []}>{render_slot(@caption)}</void-player-caption>
    </void-player>
    """
  end

  # ---------------------------------------------------------------------------
  # NavBar (static)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-nav-bar>` navigation bar."
  attr :sticky, :boolean, default: false
  attr :hide_border, :boolean, default: false
  attr :variant, :string, default: nil
  attr :rest, :global
  slot :inner_block, required: true

  def nav_bar(assigns) do
    ~H"""
    <void-nav-bar sticky={@sticky} hide-border={@hide_border} variant={@variant} {@rest}>
      {render_slot(@inner_block)}
    </void-nav-bar>
    """
  end

  # ---------------------------------------------------------------------------
  # Hamburger (interactive — void-open, void-close)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-hamburger>` menu toggle."
  attr :id, :string, default: nil
  attr :open, :boolean, default: false
  attr :size, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global

  def hamburger(assigns) do
    ~H"""
    <void-hamburger
      id={@id || auto_id("void-hamburger", @rest)}
      open={@open}
      size={@size}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-open,void-close")}
      {@rest}
    />
    """
  end

  # ---------------------------------------------------------------------------
  # ComposeInput (interactive — void-input, void-change, void-submit, void-select)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-compose-input>` chat-style input with `-description`, `-actions`, and `-suggestions` parts."
  attr :id, :string, default: nil
  attr :value, :string, default: nil
  attr :placeholder, :string, default: nil
  attr :name, :string, default: nil
  attr :disabled, :boolean, default: false
  attr :readonly, :boolean, default: false
  attr :required, :boolean, default: false
  attr :sending, :boolean, default: false
  attr :allow_empty, :boolean, default: false, doc: "send with no text while files are attached"
  attr :open, :boolean, default: false
  attr :rows, :integer, default: nil
  attr :max_rows, :integer, default: nil
  attr :maxlength, :integer, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block

  def compose_input(assigns) do
    ~H"""
    <void-compose-input
      id={@id || auto_id("void-compose-input", @rest)}
      value={@value}
      placeholder={@placeholder}
      name={@name}
      disabled={@disabled}
      readonly={@readonly}
      required={@required}
      sending={@sending}
      allow-empty={@allow_empty}
      open={@open}
      rows={@rows}
      max-rows={@max_rows}
      maxlength={@maxlength}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-input,void-change,void-submit,void-select")}
      {@rest}
    >{render_slot(@inner_block)}</void-compose-input>
    """
  end

  # ---------------------------------------------------------------------------
  # Sidebar (interactive — void-collapse, void-expand, void-resize)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-sidebar>` navigation sidebar.

  With `resizable`, put one empty `<void-sidebar-separator>` in the inner block: the user drags it (or uses its
  arrow keys) between `min_width` and `max_width`, and `void-resize` reports the new width once per resize as
  `%{"width" => "312px"}` (opt in with `events`). The dragged width survives re-renders; pass the saved one back
  as `width` to keep it across visits.
  """
  attr :id, :string, default: nil
  attr :width, :string, default: nil
  attr :collapsed_width, :string, default: nil
  attr :resizable, :boolean, default: false
  attr :min_width, :string, default: nil
  attr :max_width, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def sidebar(assigns) do
    ~H"""
    <void-sidebar
      id={@id || auto_id("void-sidebar", @rest)}
      width={@width}
      collapsed-width={@collapsed_width}
      resizable={@resizable}
      min-width={@min_width}
      max-width={@max_width}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-collapse,void-expand,void-resize")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-sidebar>
    """
  end

  # ---------------------------------------------------------------------------
  # DropdownMenu (interactive — void-select)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-dropdown-menu>` dropdown: `<void-dropdown-menu-trigger>` (wrapping one button) and `<void-dropdown-menu-content>` holding the items."
  attr :id, :string, default: nil
  attr :open, :boolean, default: false
  attr :side, :string, default: nil, doc: "top, bottom, left or right (flips when there is no room)"
  attr :align, :string, default: nil, doc: "start, center or end"
  attr :block, :boolean, default: false, doc: "fill the container: the trigger stretches and the menu is at least as wide"
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def dropdown_menu(assigns) do
    ~H"""
    <void-dropdown-menu
      id={@id || auto_id("void-dropdown-menu", @rest)}
      open={@open}
      side={@side}
      align={@align}
      block={@block}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-select")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-dropdown-menu>
    """
  end

  # ---------------------------------------------------------------------------
  # DropdownMenuItem (static)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-dropdown-menu-item>` inside `<void-dropdown-menu-content>`; `value` is sent in the `void-select` detail."
  attr :value, :string, default: nil
  attr :disabled, :boolean, default: false
  attr :destructive, :boolean, default: false
  attr :keep_open, :boolean, default: false, doc: "keep the menu open when this item is chosen"
  attr :rest, :global
  slot :inner_block, required: true

  def dropdown_menu_item(assigns) do
    ~H"""
    <void-dropdown-menu-item value={@value} disabled={@disabled} destructive={@destructive} keep-open={@keep_open} {@rest}>
      {render_slot(@inner_block)}
    </void-dropdown-menu-item>
    """
  end

  # ---------------------------------------------------------------------------
  # Toggle (interactive — void-change)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-toggle>` button."
  attr :id, :string, default: nil
  attr :pressed, :boolean, default: false
  attr :disabled, :boolean, default: false
  attr :color, :string, default: nil
  attr :size, :string, default: nil
  attr :variant, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def toggle(assigns) do
    ~H"""
    <void-toggle
      id={@id || auto_id("void-toggle", @rest)}
      pressed={@pressed}
      disabled={@disabled}
      color={@color}
      size={@size}
      variant={@variant}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-toggle>
    """
  end

  # ---------------------------------------------------------------------------
  # ToggleGroup (interactive — void-change)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-toggle-group>` button group."
  attr :id, :string, default: nil
  attr :value, :string, default: nil
  attr :multiple, :boolean, default: false
  attr :disabled, :boolean, default: false
  attr :size, :string, default: nil
  attr :color, :string, default: nil
  attr :orientation, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def toggle_group(assigns) do
    ~H"""
    <void-toggle-group
      id={@id || auto_id("void-toggle-group", @rest)}
      value={@value}
      multiple={@multiple}
      disabled={@disabled}
      size={@size}
      color={@color}
      orientation={@orientation}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-toggle-group>
    """
  end

  # ---------------------------------------------------------------------------
  # Toolbar (keyboard only — no events)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-toolbar>`: a row of controls that is one tab stop (arrow keys,
  Home and End move between its buttons, toggles and links; fields keep their own
  tab stop). Use `<.divider orientation="vertical" />` between groups. With `stretch`
  the search field fills the rest of the row.
  """
  attr :id, :string, default: nil
  attr :orientation, :string, default: nil
  attr :label, :string, default: nil
  attr :stretch, :boolean, default: false
  attr :rest, :global
  slot :inner_block, required: true

  def toolbar(assigns) do
    ~H"""
    <void-toolbar
      id={@id || auto_id("void-toolbar", @rest)}
      orientation={@orientation}
      label={@label}
      stretch={@stretch}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-toolbar>
    """
  end

  # ---------------------------------------------------------------------------
  # SegmentedControl (interactive — void-change)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-segmented-control>` selector."
  attr :id, :string, default: nil
  attr :value, :string, default: nil
  attr :size, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def segmented_control(assigns) do
    ~H"""
    <void-segmented-control
      id={@id || auto_id("void-segmented-control", @rest)}
      value={@value}
      size={@size}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-segmented-control>
    """
  end

  # ---------------------------------------------------------------------------
  # SegmentedControlItem (static)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-segmented-control-item>` inside a segmented control."
  attr :value, :string, default: nil
  attr :disabled, :boolean, default: false
  attr :rest, :global
  slot :inner_block, required: true

  def segmented_control_item(assigns) do
    ~H"""
    <void-segmented-control-item value={@value} disabled={@disabled} {@rest}>
      {render_slot(@inner_block)}
    </void-segmented-control-item>
    """
  end

  # ---------------------------------------------------------------------------
  # Splitter (interactive — void-change)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-splitter>` resizable pane container with `<void-splitter-item>` and `<void-splitter-separator>` parts."
  attr :id, :string, default: nil
  attr :orientation, :string, default: nil
  attr :disabled, :boolean, default: false
  attr :step, :integer, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def splitter(assigns) do
    ~H"""
    <void-splitter
      id={@id || auto_id("void-splitter", @rest)}
      orientation={@orientation}
      disabled={@disabled}
      step={@step}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-splitter>
    """
  end

  # ---------------------------------------------------------------------------
  # Tree (interactive — void-select, void-change)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-tree>` (WAI-ARIA tree view) for file trees and nested outlines.

  Write `<.tree_item>`s as children; give the tree an `aria-label`. `selection` is
  `single` (default) or `none`; `value` is the selected item's value.
  """
  attr :id, :string, default: nil
  attr :selection, :string, default: nil
  attr :value, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def tree(assigns) do
    ~H"""
    <void-tree
      id={@id || auto_id("void-tree", @rest)}
      selection={@selection}
      value={@value}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-tree>
    """
  end

  # ---------------------------------------------------------------------------
  # TreeItem (interactive — void-open, void-close)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-tree-item>`.

  Write its parts as children: `<void-tree-item-label>` (the text), an optional
  `<.avatar aria-hidden="true">` before it, an optional
  `<void-tree-item-description>` (a second line under it), an optional
  `<void-tree-item-meta>` (trailing badge or count) and, for a branch, a
  `<void-tree-group>` holding the nested `<.tree_item>`s. `expandable` marks a
  branch whose children are loaded on `void-open`.
  """
  attr :id, :string, default: nil
  attr :value, :string, default: nil
  attr :open, :boolean, default: false
  attr :expandable, :boolean, default: false
  attr :selected, :boolean, default: false
  attr :disabled, :boolean, default: false
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def tree_item(assigns) do
    ~H"""
    <void-tree-item
      id={@id || auto_id("void-tree-item", @rest)}
      value={@value}
      open={@open}
      expandable={@expandable}
      selected={@selected}
      disabled={@disabled}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-open,void-close")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-tree-item>
    """
  end

  # ---------------------------------------------------------------------------
  # Deck (static)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-deck>`: a stage that shows one `<.deck_item>` at a time and
  glides between them (the steps of a guided flow).

  `value` is the `name` of the item shown; change it in an assign and the deck
  moves straight to that item, forward or backward from the document order
  (`direction` `forward` or `backward` overrides it). Items not shown stay in the
  page, hidden and inert, so their form fields keep what was typed. The server
  owns `value`, so the deck sends no event back.
  """
  attr :value, :string, default: nil
  attr :direction, :string, default: nil
  attr :rest, :global
  slot :inner_block, required: true

  def deck(assigns) do
    ~H"""
    <void-deck value={@value} direction={@direction} {@rest}>
      {render_slot(@inner_block)}
    </void-deck>
    """
  end

  @doc """
  Renders a `<void-deck-item>`, one item of a `<.deck>`.

  `name` is what the deck's `value` names. Pass `active` on the item the deck
  shows, so the page shows it before the script loads.
  """
  attr :name, :string, required: true
  attr :active, :boolean, default: false
  attr :rest, :global
  slot :inner_block, required: true

  def deck_item(assigns) do
    ~H"""
    <void-deck-item name={@name} active={@active} {@rest}>
      {render_slot(@inner_block)}
    </void-deck-item>
    """
  end

  # ---------------------------------------------------------------------------
  # List and detail (interactive — void-close)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-list-detail>`: a list beside the detail of the item chosen in
  it, one column with a Back control on a narrow screen.

  Write `<void-list-detail-list>` and `<void-list-detail-content>` as plain tags
  inside, with a `<void-list-detail-back>` around the Back control first in the
  content. Pass `open` while an item is open, at every width. Back is usually a
  `<.link patch={...}>` to the list, which clears `open` through the assigns;
  otherwise take `void-close` with `events`.
  """
  attr :id, :string, default: nil
  attr :open, :boolean, default: false
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def list_detail(assigns) do
    ~H"""
    <void-list-detail
      id={@id || auto_id("void-list-detail", @rest)}
      open={@open}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-close")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-list-detail>
    """
  end

  # ---------------------------------------------------------------------------
  # Stat (static)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-stat>` metric display."
  attr :label, :string, default: nil
  attr :value, :string, default: nil
  attr :delta, :string, default: nil
  attr :description, :string, default: nil
  attr :trend, :string, default: nil
  attr :color, :string, default: nil
  attr :size, :string, default: nil
  attr :rest, :global

  def stat(assigns) do
    ~H"""
    <void-stat
      label={@label}
      value={@value}
      delta={@delta}
      description={@description}
      trend={@trend}
      color={@color}
      size={@size}
      {@rest}
    />
    """
  end

  # ---------------------------------------------------------------------------
  # Indicator (static)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-indicator>` badge/notification dot."
  attr :color, :string, default: nil
  attr :size, :string, default: nil
  attr :count, :integer, default: nil
  attr :ping, :boolean, default: false
  attr :placement, :string, default: nil
  attr :rest, :global
  slot :inner_block, required: true

  def indicator(assigns) do
    ~H"""
    <void-indicator
      color={@color}
      size={@size}
      count={@count}
      ping={@ping}
      placement={@placement}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-indicator>
    """
  end

  # ---------------------------------------------------------------------------
  # Menu (interactive — void-select)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-menu>` command menu.

  Write its parts as children, in this order: an optional `<void-menu-search>` around one
  `<input type="search">` (present means searchable), `<void-menu-content>` holding the `menu_item`s and
  `menu_group`s, and an optional `<void-menu-empty>` shown instead of the default "No results found".
  """
  attr :id, :string, default: nil
  attr :open, :boolean, default: false
  attr :size, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def menu(assigns) do
    ~H"""
    <void-menu
      id={@id || auto_id("void-menu", @rest)}
      open={@open}
      size={@size}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-select")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-menu>
    """
  end

  # ---------------------------------------------------------------------------
  # MenuItem (static)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-menu-item>` inside a menu's content. Its text is the label; an optional
  `<void-menu-item-icon>` first and `<void-menu-item-shortcut>` last are written as children.
  """
  attr :value, :string, default: nil
  attr :disabled, :boolean, default: false
  attr :rest, :global
  slot :inner_block, required: true

  def menu_item(assigns) do
    ~H"""
    <void-menu-item value={@value} disabled={@disabled} {@rest}>
      {render_slot(@inner_block)}
    </void-menu-item>
    """
  end

  # ---------------------------------------------------------------------------
  # MenuGroup (static)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-menu-group>` inside a menu's content. Write its heading as the first child,
  `<void-menu-group-label>`, then the items.
  """
  attr :rest, :global
  slot :inner_block, required: true

  def menu_group(assigns) do
    ~H"""
    <void-menu-group {@rest}>
      {render_slot(@inner_block)}
    </void-menu-group>
    """
  end

  # ---------------------------------------------------------------------------
  # Carousel (interactive — void-change)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-carousel>` image/content slider.

  Write its parts as children, in this order: `<void-carousel-content>` holding one
  `<void-carousel-item>` per slide, then the optional controls `carousel_previous`, `carousel_next` and an
  empty `<void-carousel-indicators>` (a control is shown when written).

  With `autoplay`, write `<void-carousel-pause>` around an empty `<button type="button">` before the content:
  it pauses and plays the slides. `paused` starts them paused.
  """
  attr :id, :string, default: nil
  attr :index, :integer, default: 0
  attr :loop, :boolean, default: false
  attr :autoplay, :boolean, default: false
  attr :paused, :boolean, default: false
  attr :interval, :integer, default: nil
  attr :size, :string, default: nil
  attr :orientation, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def carousel(assigns) do
    ~H"""
    <void-carousel
      id={@id || auto_id("void-carousel", @rest)}
      index={@index}
      loop={@loop}
      autoplay={@autoplay}
      paused={@paused}
      interval={@interval}
      size={@size}
      orientation={@orientation}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-carousel>
    """
  end

  # ---------------------------------------------------------------------------
  # CarouselPrevious, CarouselNext (static)
  # ---------------------------------------------------------------------------

  @doc """
  Renders the `<void-carousel-previous>` arrow of a carousel. Give it an `aria-label`; with no content it shows
  the theme arrow.
  """
  attr :rest, :global
  slot :inner_block

  def carousel_previous(assigns) do
    ~H"""
    <void-carousel-previous {@rest}>{render_slot(@inner_block)}</void-carousel-previous>
    """
  end

  @doc """
  Renders the `<void-carousel-next>` arrow of a carousel. Give it an `aria-label`; with no content it shows the
  theme arrow.
  """
  attr :rest, :global
  slot :inner_block

  def carousel_next(assigns) do
    ~H"""
    <void-carousel-next {@rest}>{render_slot(@inner_block)}</void-carousel-next>
    """
  end

  # ---------------------------------------------------------------------------
  # Calendar (interactive — void-change)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-calendar>` date picker grid."
  attr :id, :string, default: nil
  attr :value, :string, default: nil
  attr :min, :string, default: nil
  attr :max, :string, default: nil
  attr :disabled, :boolean, default: false
  attr :size, :string, default: nil
  attr :locale, :string, default: nil
  attr :first_day, :integer, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global

  def calendar(assigns) do
    ~H"""
    <void-calendar
      id={@id || auto_id("void-calendar", @rest)}
      value={@value}
      min={@min}
      max={@max}
      disabled={@disabled}
      size={@size}
      locale={@locale}
      first-day={@first_day}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    />
    """
  end

  # ---------------------------------------------------------------------------
  # DatePicker (interactive — void-change)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-date-picker>` input with calendar dropdown."
  attr :id, :string, default: nil
  attr :value, :string, default: nil
  attr :min, :string, default: nil
  attr :max, :string, default: nil
  attr :disabled, :boolean, default: false
  attr :size, :string, default: nil
  attr :locale, :string, default: nil
  attr :first_day, :integer, default: nil
  attr :open, :boolean, default: false
  attr :placeholder, :string, default: nil

  attr :format, :string,
    default: nil,
    doc: "a pattern of `YYYY`, `MM` and `DD`, or `long` for the date in words"

  attr :color, :string, default: nil
  attr :error, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global

  def date_picker(assigns) do
    ~H"""
    <void-date-picker
      id={@id || auto_id("void-date-picker", @rest)}
      value={@value}
      min={@min}
      max={@max}
      disabled={@disabled}
      size={@size}
      locale={@locale}
      first-day={@first_day}
      open={@open}
      placeholder={@placeholder}
      format={@format}
      color={@color}
      error={@error}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    />
    """
  end

  # ---------------------------------------------------------------------------
  # TimePicker (interactive — void-change)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-time-picker>` input with a list of times."
  attr :id, :string, default: nil
  attr :value, :string, default: nil, doc: "`HH:MM` in 24 hours, whatever clock is shown; `min` and `max` too"
  attr :min, :string, default: nil
  attr :max, :string, default: nil
  attr :step, :integer, default: nil, doc: "minutes between the times in the list (30); any minute can be typed"
  attr :hour_cycle, :string, default: nil, doc: "`h12` or `h23`; without it the locale decides"
  attr :disabled, :boolean, default: false
  attr :size, :string, default: nil
  attr :locale, :string, default: nil
  attr :open, :boolean, default: false
  attr :placeholder, :string, default: nil
  attr :color, :string, default: nil
  attr :error, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global

  def time_picker(assigns) do
    ~H"""
    <void-time-picker
      id={@id || auto_id("void-time-picker", @rest)}
      value={@value}
      min={@min}
      max={@max}
      step={@step}
      hour-cycle={@hour_cycle}
      disabled={@disabled}
      size={@size}
      locale={@locale}
      open={@open}
      placeholder={@placeholder}
      color={@color}
      error={@error}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    />
    """
  end

  # ---------------------------------------------------------------------------
  # NumberInput (interactive — void-change)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-number-input>` numeric stepper.

  Straight in a `<void-row>` or a `<void-toolbar>`, a field with `min` and `max` is as wide as its longest
  allowed number; in a `<void-field>` it is as wide as the other fields.
  """
  attr :id, :string, default: nil
  attr :value, :any, default: nil
  attr :min, :any, default: nil
  attr :max, :any, default: nil
  attr :step, :any, default: nil, doc: "a number, or `\"any\"` for no step constraint (the buttons then step by 1)"
  attr :precision, :integer, default: nil
  attr :disabled, :boolean, default: false
  attr :readonly, :boolean, default: false
  attr :size, :string, default: nil
  attr :color, :string, default: nil
  attr :placeholder, :string, default: nil
  attr :controls, :string, default: nil
  attr :label, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global

  def number_input(assigns) do
    ~H"""
    <void-number-input
      id={@id || auto_id("void-number-input", @rest)}
      value={@value}
      min={@min}
      max={@max}
      step={@step}
      precision={@precision}
      disabled={@disabled}
      readonly={@readonly}
      size={@size}
      color={@color}
      placeholder={@placeholder}
      controls={@controls}
      label={@label}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    />
    """
  end

  # ---------------------------------------------------------------------------
  # Collapsible (interactive — void-open, void-close)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-collapsible>` expandable section.

  Write its parts as children: `<void-collapsible-trigger>` (the heading text), an optional
  `<void-collapsible-actions>` (buttons, a menu or a switch at the end of the trigger's row; they never toggle it)
  and `<void-collapsible-content>`.
  """
  attr :id, :string, default: nil
  attr :open, :boolean, default: false
  attr :disabled, :boolean, default: false
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def collapsible(assigns) do
    ~H"""
    <void-collapsible
      id={@id || auto_id("void-collapsible", @rest)}
      open={@open}
      disabled={@disabled}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-open,void-close")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-collapsible>
    """
  end

  # ---------------------------------------------------------------------------
  # Editable (interactive — void-change, void-cancel)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-editable>` inline-editable text field."
  attr :id, :string, default: nil
  attr :value, :string, default: nil
  attr :editing, :boolean, default: false
  attr :disabled, :boolean, default: false
  attr :placeholder, :string, default: nil
  attr :submit_mode, :string, default: nil
  attr :size, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global

  def editable(assigns) do
    ~H"""
    <void-editable
      id={@id || auto_id("void-editable", @rest)}
      value={@value}
      editing={@editing}
      disabled={@disabled}
      placeholder={@placeholder}
      submit-mode={@submit_mode}
      size={@size}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change,void-cancel")}
      {@rest}
    />
    """
  end

  # ---------------------------------------------------------------------------
  # HoverCard (static — hover-based, no server events)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-hover-card>` hover-triggered card: `<void-hover-card-trigger>` (wrapping the link) and `<void-hover-card-content>` children."
  attr :open, :boolean, default: false
  attr :side, :string, default: nil
  attr :align, :string, default: nil, doc: "start, center or end"
  attr :open_delay, :integer, default: nil
  attr :close_delay, :integer, default: nil
  attr :rest, :global
  slot :inner_block, required: true

  def hover_card(assigns) do
    ~H"""
    <void-hover-card
      open={@open}
      side={@side}
      align={@align}
      open-delay={@open_delay}
      close-delay={@close_delay}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-hover-card>
    """
  end

  # ---------------------------------------------------------------------------
  # PinInput (interactive — void-change, void-complete)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-pin-input>` verification code input."
  attr :id, :string, default: nil
  attr :length, :integer, default: nil
  attr :groups, :string, default: nil
  attr :value, :string, default: nil
  attr :disabled, :boolean, default: false
  attr :mask, :boolean, default: false
  attr :type, :string, default: nil
  attr :size, :string, default: nil
  attr :color, :string, default: nil
  attr :placeholder, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global

  def pin_input(assigns) do
    ~H"""
    <void-pin-input
      id={@id || auto_id("void-pin-input", @rest)}
      length={@length}
      groups={@groups}
      value={@value}
      disabled={@disabled}
      mask={@mask}
      type={@type}
      size={@size}
      color={@color}
      placeholder={@placeholder}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change,void-complete")}
      {@rest}
    />
    """
  end

  # ---------------------------------------------------------------------------
  # TagsInput (interactive — void-change)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-tags-input>` tag entry field."
  attr :id, :string, default: nil
  attr :disabled, :boolean, default: false
  attr :readonly, :boolean, default: false
  attr :max, :integer, default: nil
  attr :placeholder, :string, default: nil
  attr :size, :string, default: nil
  attr :color, :string, default: nil
  attr :variant, :string, default: nil
  attr :allow_duplicates, :boolean, default: false
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global

  def tags_input(assigns) do
    ~H"""
    <void-tags-input
      id={@id || auto_id("void-tags-input", @rest)}
      disabled={@disabled}
      readonly={@readonly}
      max={@max}
      placeholder={@placeholder}
      size={@size}
      color={@color}
      variant={@variant}
      allow-duplicates={@allow_duplicates}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    />
    """
  end

  # ---------------------------------------------------------------------------
  # NavMenu (static — container)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-nav-menu>`: site navigation as links and buttons that show a panel of links. It is a
  navigation landmark; name it with `aria-label` when the page has more than one.
  """
  attr :orientation, :string, default: nil
  attr :width, :string, default: nil
  attr :rest, :global
  slot :inner_block, required: true

  def nav_menu(assigns) do
    ~H"""
    <void-nav-menu orientation={@orientation} width={@width} {@rest}>
      {render_slot(@inner_block)}
    </void-nav-menu>
    """
  end

  # ---------------------------------------------------------------------------
  # NavMenuItem (interactive — void-open, void-close)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-nav-menu-item>` navigation menu item. Write its parts as children:
  `<void-nav-menu-trigger>` around one `<button>` (opens a dropdown) or `<a href>` (navigates), and for a
  dropdown `<void-nav-menu-content>` after it.
  """
  attr :id, :string, default: nil
  attr :open, :boolean, default: false
  attr :disabled, :boolean, default: false
  attr :current, :boolean, default: false
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def nav_menu_item(assigns) do
    ~H"""
    <void-nav-menu-item
      id={@id || auto_id("void-nav-menu-item", @rest)}
      open={@open}
      disabled={@disabled}
      current={@current}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-open,void-close")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-nav-menu-item>
    """
  end

  # ---------------------------------------------------------------------------
  # ColorPicker (interactive — void-change)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-color-picker>` color selection input."
  attr :id, :string, default: nil
  attr :value, :string, default: nil
  attr :disabled, :boolean, default: false
  attr :size, :string, default: nil
  attr :hide_input, :boolean, default: false
  attr :compact, :boolean, default: false
  attr :open, :boolean, default: false
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global

  def color_picker(assigns) do
    ~H"""
    <void-color-picker
      id={@id || auto_id("void-color-picker", @rest)}
      value={@value}
      disabled={@disabled}
      size={@size}
      hide-input={@hide_input}
      compact={@compact}
      open={@open}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    />
    """
  end

  # ---------------------------------------------------------------------------
  # ActionInput (interactive — void-input, void-change, void-action)
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-action-input>` input with an attached icon button."
  attr :id, :string, default: nil
  attr :value, :string, default: nil
  attr :placeholder, :string, default: nil
  attr :disabled, :boolean, default: false
  attr :readonly, :boolean, default: false
  attr :size, :string, default: nil
  attr :color, :string, default: nil
  attr :icon, :string, default: nil
  attr :action_label, :string, default: nil
  attr :icon_side, :string, default: nil
  attr :type, :string, default: nil
  attr :autocomplete, :string, default: nil
  attr :minlength, :integer, default: nil
  attr :maxlength, :integer, default: nil
  attr :pattern, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global, include: ~w(inputmode enterkeyhint autocapitalize autocorrect spellcheck)

  def action_input(assigns) do
    ~H"""
    <void-action-input
      id={@id || auto_id("void-action-input", @rest)}
      value={@value}
      placeholder={@placeholder}
      disabled={@disabled}
      readonly={@readonly}
      size={@size}
      color={@color}
      icon={@icon}
      action-label={@action_label}
      icon-side={@icon_side}
      type={@type}
      autocomplete={@autocomplete}
      minlength={@minlength}
      maxlength={@maxlength}
      pattern={@pattern}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-input,void-change,void-action")}
      {@rest}
    />
    """
  end

  # ---------------------------------------------------------------------------
  # Charts (data is the JSON `data` attribute, so the first static render already draws)
  # ---------------------------------------------------------------------------

  @chart_data_doc """
  The chart's data, a map that is encoded as JSON into the element's `data` attribute (keys may be atoms
  or strings), so the first, static render already contains it and the chart draws with no script and no
  hook. A string is taken as JSON already. Render a new value to update the chart; an unchanged value
  leaves the attribute alone and does not animate the chart again.
  """

  # The JSON text of a chart's data (a map or list), or nil to leave the attribute off.
  defp chart_json(nil), do: nil
  defp chart_json(json) when is_binary(json), do: json
  defp chart_json(data), do: Phoenix.json_library().encode!(data)

  @doc """
  Renders a `<void-bar-chart>`. Pass `data` as `%{series: [%{name: "2025", values: [4, 8]}], labels: ["Q1", "Q2"]}`.

  Set `aria_label`: it names the drawing, whose groups the arrow keys read, and is the caption of a data table
  that carries the values for assistive technology; `show_table` shows that table below the chart. `variant` is
  `"filled"`, `"ticks"`, `"outline"` or `"wireframe"`, and `orientation="horizontal"` lays the bars on their side.
  `hide_legend` leaves out the names of the series.

  `texts` beside the `values` of a series are read in place of the numbers, such as `"1 h 22 min"`, and `missing_text`
  for a value that is `nil`, such as `"Not known yet"`.
  """
  attr :data, :any, default: nil, doc: @chart_data_doc
  attr :height, :integer, default: nil
  attr :show_value, :boolean, default: false
  attr :show_table, :boolean, default: false
  attr :variant, :string, default: nil
  attr :orientation, :string, default: nil
  attr :hide_legend, :boolean, default: false
  attr :stagger, :integer, default: nil
  attr :missing_text, :string, default: nil
  attr :aria_label, :string, default: nil
  attr :rest, :global

  def bar_chart(assigns) do
    ~H"""
    <void-bar-chart
      data={chart_json(@data)}
      height={@height}
      show-value={@show_value}
      show-table={@show_table}
      variant={@variant}
      orientation={@orientation}
      hide-legend={@hide_legend}
      stagger={@stagger}
      missing-text={@missing_text}
      aria-label={@aria_label}
      {@rest}
    />
    """
  end

  @doc """
  Renders a `<void-line-chart>`. Pass `data` as `%{series: [%{name: "Visitors", values: [3, 5, 4]}], labels: ["Mon", "Tue", "Wed"]}`.

  Set `aria_label`: it names the drawing, whose points the arrow keys read, and is the caption of a data table
  that carries the values for assistive technology; `show_table` shows that table below the chart. `hide_legend`
  leaves out the names of the series and `hide_latest` the latest value at the end of each line.

  `texts` beside the `values` of a series are read in place of the numbers, such as `"1 h 22 min"`, and `missing_text`
  for a value that is `nil`, such as `"Not known yet"`.
  """
  attr :data, :any, default: nil, doc: @chart_data_doc
  attr :height, :integer, default: nil
  attr :show_value, :boolean, default: false
  attr :show_table, :boolean, default: false
  attr :variant, :string, default: nil
  attr :interpolation, :string, default: nil
  attr :hide_legend, :boolean, default: false
  attr :hide_latest, :boolean, default: false
  attr :missing_text, :string, default: nil
  attr :aria_label, :string, default: nil
  attr :rest, :global

  def line_chart(assigns) do
    ~H"""
    <void-line-chart
      data={chart_json(@data)}
      height={@height}
      show-value={@show_value}
      show-table={@show_table}
      variant={@variant}
      interpolation={@interpolation}
      hide-legend={@hide_legend}
      hide-latest={@hide_latest}
      missing-text={@missing_text}
      aria-label={@aria_label}
      {@rest}
    />
    """
  end

  @doc """
  Renders a `<void-donut-chart>`. Pass `data` as `%{segments: [%{name: "Search", value: 40}, %{name: "Direct", value: 25}]}`.

  `variant` is `"ticks"` (the default look), `"filled"`, `"outline"` or `"wireframe"`. `gaps` is a number
  (percent of the ring given to gaps, 1 when not set); pass `0` for none, as `false` writes no attribute. Set `aria_label`: it names the ring, whose
  segments the arrow keys read, and is the caption of a data table that carries the values for assistive
  technology; `show_table` shows that table below the chart. `hide_list` leaves out the list of the segments beside
  the ring and `hide_total_label` the word under the total.

  `text` in a segment and `totalText` beside `segments` are read in place of the numbers, such as `"1 h 22 min"`, and `missing_text`
  for a value that is `nil`, such as `"Not known yet"`.
  """
  attr :data, :any, default: nil, doc: @chart_data_doc
  attr :size, :integer, default: nil
  attr :inner, :float, default: nil
  attr :gaps, :any, default: nil
  attr :variant, :string, default: nil
  attr :show_value, :boolean, default: false
  attr :show_total, :boolean, default: false
  attr :hide_list, :boolean, default: false
  attr :hide_total_label, :boolean, default: false
  attr :show_table, :boolean, default: false
  attr :missing_text, :string, default: nil
  attr :aria_label, :string, default: nil
  attr :rest, :global

  def donut_chart(assigns) do
    ~H"""
    <void-donut-chart
      data={chart_json(@data)}
      size={@size}
      inner={@inner}
      gaps={@gaps}
      variant={@variant}
      show-value={@show_value}
      show-total={@show_total}
      hide-list={@hide_list}
      hide-total-label={@hide_total_label}
      show-table={@show_table}
      missing-text={@missing_text}
      aria-label={@aria_label}
      {@rest}
    />
    """
  end

  @doc """
  Renders a `<void-gauge>`.

  For a single reading pass `value` (with `min`, `max` and `unit`). For a gauge split into parts pass
  `data` as `%{segments: [%{name: "Used", value: 40}]}`, and for colour bands pass `zones` as
  `[%{from: 0, to: 60, color: "success"}]`; both are encoded as JSON attributes. Set `aria_label`: the
  drawing is hidden from assistive technology and a data table captioned with it carries the reading;
  `show_table` shows that table below the gauge.

  `circular` is `"full"`, `"semi"` or `"triple"`; `gaps` is `true`, `false` or a number.
  """
  attr :value, :any, default: nil
  attr :min, :any, default: nil
  attr :max, :any, default: nil
  attr :unit, :string, default: nil
  attr :data, :any, default: nil, doc: @chart_data_doc
  attr :zones, :any, default: nil, doc: "Colour bands, a list of `%{from: 0, to: 60, color: \"success\"}`, encoded like `data`."
  attr :size, :integer, default: nil
  attr :thickness, :integer, default: nil
  attr :circular, :string, default: nil
  attr :variant, :string, default: nil
  attr :hide_value, :boolean, default: false
  attr :unit_inline, :boolean, default: false
  attr :fraction_digits, :integer, default: nil
  attr :tick_major, :integer, default: nil
  attr :tick_minor, :integer, default: nil
  attr :hide_tick_min, :boolean, default: false
  attr :hide_tick_max, :boolean, default: false
  attr :segments_sort, :string, default: nil
  attr :gaps, :any, default: nil
  attr :show_table, :boolean, default: false
  attr :aria_label, :string, default: nil
  attr :rest, :global

  def gauge(assigns) do
    ~H"""
    <void-gauge
      value={@value}
      min={@min}
      max={@max}
      unit={@unit}
      data={chart_json(@data)}
      zones={chart_json(@zones)}
      size={@size}
      thickness={@thickness}
      circular={@circular}
      variant={@variant}
      hide-value={@hide_value}
      unit-inline={@unit_inline}
      fraction-digits={@fraction_digits}
      tick-major={@tick_major}
      tick-minor={@tick_minor}
      hide-tick-min={@hide_tick_min}
      hide-tick-max={@hide_tick_max}
      segments-sort={@segments_sort}
      gaps={@gaps}
      show-table={@show_table}
      aria-label={@aria_label}
      {@rest}
    />
    """
  end

  # ---------------------------------------------------------------------------
  # Code (interactive with a copy part — void-copy) and Diff (static)
  # ---------------------------------------------------------------------------

  @doc """
  Renders a `<void-code>` block of code.

  Write the code as a native `<pre><code>` inside: the text, or one `<void-code-line>` per line when you want
  `line_numbers`. Before the `<pre>` come the optional parts, `<void-code-title>` (a file name or the language)
  and `<void-code-copy>` wrapping the one button that copies the code. No highlighter is included: import the
  npm package `@voidable/highlight` in `app.js` and the code is coloured in the page, by its `language` or the file
  name in the title, or put the highlighted spans of your own (Makeup, for example) inside the `<code>` or the lines.

      <.code line_numbers>
        <void-code-title>lib/greeter.ex</void-code-title>
        <void-code-copy><button type="button"></button></void-code-copy>
        <pre><code><void-code-line :for={line <- @lines}>{line}</void-code-line></code></pre>
      </.code>

  With `events`, a copy pushes `void-copy` (`%{"value" => text}`).
  """
  attr :id, :string, default: nil
  attr :language, :string, default: nil
  attr :line_numbers, :boolean, default: false
  attr :wrap, :boolean, default: false
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def code(assigns) do
    ~H"""
    <void-code
      id={@id || (@events && auto_id("void-code", @rest))}
      language={@language}
      line-numbers={@line_numbers}
      wrap={@wrap}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-copy")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-code>
    """
  end

  @doc """
  Renders a `<void-log-view>`, a live log: the output of a service, a build or a worker.

  Lines are added in the browser with the element's `append()`, never by rendering them again: push them to a hook
  of your own that calls it. Write the parts inside: an optional `<void-log-view-header>`, an empty
  `<void-log-view-body>` and an optional `<void-log-view-latest>`. Text in the body becomes the first lines.

      <.log_view id="build-log" follow show_time max_lines={50_000}>
        <void-log-view-header>
          <void-log-view-title>build</void-log-view-title>
          <void-log-view-search><input type="search" /></void-log-view-search>
          <void-log-view-count></void-log-view-count>
          <void-log-view-copy><button type="button"></button></void-log-view-copy>
        </void-log-view-header>
        <void-log-view-body></void-log-view-body>
        <void-log-view-latest><button type="button"></button></void-log-view-latest>
      </.log_view>

  With `events`, it pushes `void-follow` and `void-unfollow` (`%{"reason" => reason}`) and `void-copy`
  (`%{"value" => text}`, the whole log).
  """
  attr :id, :string, default: nil
  attr :follow, :boolean, default: false
  attr :show_time, :boolean, default: false
  attr :copy_time, :boolean, default: false
  attr :max_lines, :integer, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def log_view(assigns) do
    ~H"""
    <void-log-view
      id={@id || (@events && auto_id("void-log-view", @rest))}
      follow={@follow}
      show-time={@show_time}
      copy-time={@copy_time}
      max-lines={@max_lines}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-follow void-unfollow void-copy")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-log-view>
    """
  end

  @doc """
  Renders a `<void-diff>`, a diff your application computed: unified, or split with `layout="split"`.

  Write an optional `<void-diff-title>` (the file name) and `<void-diff-actions>` (a badge, counts, buttons),
  then one `<void-diff-hunk>` per hunk, each holding an optional `<void-diff-header>` and one `<void-diff-line>`
  per line. A line's `kind` is `add`, `del` or `context` (the default); `old` and `new` are its line numbers,
  shown with `line_numbers`. Wrap the words that changed inside a line in `<ins>` and `<del>`;
  `hide_underline` marks them by a stronger fill alone, for code. In a split diff a
  hunk holds `<void-diff-row>`s of two `<void-diff-cell>`s, each with `side` (left or right), `kind` and `line`. Wrap the hunks in
  `<void-diff-body>` to make the header stick; put a `<void-diff-thread>` after a line for a review thread, a
  `<void-diff-expand>` between hunks for hidden lines and a `<void-diff-empty>` when there are none to show.

  With the npm package `@voidable/highlight` imported in `app.js` the lines are coloured in the page, by the
  `language` or the file name in the title. Render the text of each line as it is, without spans.

  `collapsible` makes the title toggle the lines (`open` shows them); `commentable` offers a comment on every
  numbered line. With `events`, a comment pushes `void-diff-comment` (`%{"side" => "left" | "right", "line" => n}`)
  and an expand bar `void-diff-expand` (`%{"direction" => ..., "start" => ..., "end" => ..., "hunk" => ...}`).

      <.diff line_numbers>
        <void-diff-title>{@file}</void-diff-title>
        <void-diff-hunk :for={hunk <- @hunks}>
          <void-diff-header>{hunk.header}</void-diff-header>
          <void-diff-line :for={line <- hunk.lines} kind={line.kind} old={line.old} new={line.new}>{line.text}</void-diff-line>
        </void-diff-hunk>
      </.diff>
  """
  attr :id, :string, default: nil
  attr :layout, :string, default: nil, values: [nil, "unified", "split"]
  attr :language, :string, default: nil
  attr :line_numbers, :boolean, default: false
  attr :wrap, :boolean, default: false
  attr :hide_underline, :boolean, default: false
  attr :collapsible, :boolean, default: false
  attr :open, :boolean, default: false
  attr :commentable, :boolean, default: false
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def diff(assigns) do
    ~H"""
    <void-diff
      id={@id || (@events && auto_id("void-diff", @rest))}
      layout={@layout}
      language={@language}
      line-numbers={@line_numbers}
      wrap={@wrap}
      hide-underline={@hide_underline}
      collapsible={@collapsible}
      open={@open}
      commentable={@commentable}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-diff-comment,void-diff-expand,void-open,void-close")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-diff>
    """
  end

  # ---------------------------------------------------------------------------
  # Reaction & Emoji Picker
  # ---------------------------------------------------------------------------

  @doc "Renders a `<void-reaction>` pressable pill with child glyph content."
  attr :id, :string, default: nil
  attr :value, :string, default: nil
  attr :pressed, :boolean, default: false
  attr :count, :integer, default: nil
  attr :label, :string, default: nil
  attr :disabled, :boolean, default: false
  attr :color, :string, default: nil
  attr :size, :string, default: nil
  attr :variant, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block, required: true

  def reaction(assigns) do
    ~H"""
    <void-reaction
      id={@id || (@events && auto_id("void-reaction", @rest))}
      value={@value}
      pressed={@pressed}
      count={@count}
      label={@label}
      disabled={@disabled}
      color={@color}
      size={@size}
      variant={@variant}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, "void-change")}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-reaction>
    """
  end

  @doc "Renders an inline `<void-emoji-picker>` (compose inside `<.popover close_on_select>` for a popup). `custom` adds pictures to the catalog. With `manual`, answer `void-input` with the custom entries for the typed text, and append the next page of them on `void-load-more`."
  attr :id, :string, default: nil
  attr :quick, :any, default: nil
  attr :custom, :any, default: nil, doc: "A list of maps (or its JSON): `value` (an id, what `void-select` returns), `label`, `src`, and optionally `still`, `keywords` and `category`."
  attr :manual, :boolean, default: false, doc: "The application searches and pages the `custom` entries (`void-input` per keystroke, `void-load-more` near their end); they are shown unfiltered."
  attr :hide_search, :boolean, default: false
  attr :hide_skin_tone, :boolean, default: false
  attr :skin_tone, :string, default: nil, doc: "default, light, medium-light, medium, medium-dark or dark"
  attr :columns, :integer, default: nil
  attr :placeholder, :string, default: nil
  attr :size, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global

  def emoji_picker(assigns) do
    ~H"""
    <void-emoji-picker
      id={@id || (@events && auto_id("void-emoji-picker", @rest))}
      quick={is_list(@quick) && Jason.encode!(@quick) || @quick}
      custom={is_list(@custom) && Jason.encode!(@custom) || @custom}
      manual={@manual}
      hide-search={@hide_search}
      hide-skin-tone={@hide_skin_tone}
      skin-tone={@skin_tone}
      columns={@columns}
      placeholder={@placeholder}
      size={@size}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, if(@manual, do: "void-select,void-skin-tone-change,void-input,void-load-more", else: "void-select,void-skin-tone-change"))}
      {@rest}
    />
    """
  end

  @doc """
  Renders an inline `<void-sticker-picker>`: a searchable grid of the pictures in `stickers` (compose inside
  `<.popover close_on_select>` for a popup).

  Write an optional `<void-sticker-picker-empty>` as its child: it is shown while there are no stickers, with room for
  an upload button. With `manual`, answer `void-input` with the stickers for the typed text, and append the next page
  of them on `void-load-more`.
  """
  attr :id, :string, default: nil
  attr :stickers, :any, default: nil, doc: "A list of maps (or its JSON): `value` (an id, what `void-select` returns), `label`, `src`, and optionally `still`, `keywords` and `category`."
  attr :manual, :boolean, default: false, doc: "The application searches and pages the stickers (`void-input` per keystroke, `void-load-more` near their end); they are shown unfiltered."
  attr :hide_search, :boolean, default: false
  attr :columns, :integer, default: nil
  attr :placeholder, :string, default: nil
  attr :size, :string, default: nil
  attr :events, :any, default: nil, doc: @events_doc
  attr :rest, :global
  slot :inner_block

  def sticker_picker(assigns) do
    ~H"""
    <void-sticker-picker
      id={@id || (@events && auto_id("void-sticker-picker", @rest))}
      stickers={is_list(@stickers) && Jason.encode!(@stickers) || @stickers}
      manual={@manual}
      hide-search={@hide_search}
      columns={@columns}
      placeholder={@placeholder}
      size={@size}
      phx-hook={void_hook(@events)}
      data-void-events={void_events(@events, if(@manual, do: "void-select,void-input,void-load-more", else: "void-select"))}
      {@rest}
    >
      {render_slot(@inner_block)}
    </void-sticker-picker>
    """
  end
end
