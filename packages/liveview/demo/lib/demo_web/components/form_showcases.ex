defmodule DemoWeb.FormShowcases do
  @moduledoc """
  Storybook-style showcase functions for form-related VoidableUI components.

  Each public function is a Phoenix function component that renders examples
  of a component with various props.
  """

  use Phoenix.Component

  # ---------------------------------------------------------------------------
  # Input
  # ---------------------------------------------------------------------------

  def input(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Default</h3>
      <VoidableUI.Components.input id="input-1" events placeholder="Enter text..." />
    </div>
    <div class="showcase-section">
      <h3>Types</h3>
      <div style="display: flex; flex-direction: column; gap: 1rem;">
        <VoidableUI.Components.input id="input-2" events type="text" placeholder="Text input" />
        <VoidableUI.Components.input id="input-3" events type="email" placeholder="Email input" />
        <VoidableUI.Components.input id="input-4" events type="password" placeholder="Password input" />
        <VoidableUI.Components.input id="input-5" events type="number" placeholder="Number input" />
      </div>
    </div>
    <div class="showcase-section">
      <h3>States</h3>
      <div style="display: flex; flex-direction: column; gap: 1rem;">
        <VoidableUI.Components.input id="input-6" events placeholder="Disabled" disabled />
        <VoidableUI.Components.input id="input-7" events placeholder="Read only" readonly value="Read only value" />
        <VoidableUI.Components.input id="input-8" events placeholder="Required" required />
        <VoidableUI.Components.input id="input-9" events placeholder="With error" error="This field is required" />
      </div>
    </div>
    <div class="showcase-section">
      <h3>Sizes</h3>
      <div style="display: flex; flex-direction: column; gap: 1rem;">
        <VoidableUI.Components.input id="input-10" events size="sm" placeholder="Small" />
        <VoidableUI.Components.input id="input-11" events placeholder="Medium" />
        <VoidableUI.Components.input id="input-12" events size="lg" placeholder="Large" />
      </div>
    </div>
    """
  end

  # ---------------------------------------------------------------------------
  # Textarea
  # ---------------------------------------------------------------------------

  def textarea(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Default</h3>
      <VoidableUI.Components.textarea id="textarea-1" events placeholder="Enter some text..." />
    </div>
    <div class="showcase-section">
      <h3>With Rows</h3>
      <VoidableUI.Components.textarea id="textarea-2" events placeholder="5 rows tall" rows={5} />
    </div>
    <div class="showcase-section">
      <h3>Resize Variants</h3>
      <div style="display: flex; flex-direction: column; gap: 1rem;">
        <VoidableUI.Components.textarea id="textarea-3" events placeholder="No resize" resize="none" />
        <VoidableUI.Components.textarea id="textarea-4" events placeholder="Vertical resize" resize="vertical" />
        <VoidableUI.Components.textarea id="textarea-5" events placeholder="Both directions" resize="both" />
      </div>
    </div>
    <div class="showcase-section">
      <h3>States</h3>
      <div style="display: flex; flex-direction: column; gap: 1rem;">
        <VoidableUI.Components.textarea id="textarea-6" events placeholder="Disabled" disabled />
        <VoidableUI.Components.textarea id="textarea-7" events placeholder="Read only" readonly value="Read only value" />
        <VoidableUI.Components.textarea id="textarea-8" events placeholder="With error" error="This field is required" />
      </div>
    </div>
    <div class="showcase-section">
      <h3>Sizes</h3>
      <div style="display: flex; flex-direction: column; gap: 1rem;">
        <VoidableUI.Components.textarea id="textarea-9" events size="sm" placeholder="Small" />
        <VoidableUI.Components.textarea id="textarea-10" events placeholder="Medium" />
        <VoidableUI.Components.textarea id="textarea-11" events size="lg" placeholder="Large" />
      </div>
    </div>
    """
  end

  # ---------------------------------------------------------------------------
  # Select
  # ---------------------------------------------------------------------------

  def select(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Default</h3>
      <VoidableUI.Components.select id="select-1" events>
        <select>
          <option value="">Select an option...</option>
          <option value="a">Option A</option>
          <option value="b">Option B</option>
          <option value="c">Option C</option>
        </select>
      </VoidableUI.Components.select>
    </div>
    <div class="showcase-section">
      <h3>States</h3>
      <div style="display: flex; flex-direction: column; gap: 1rem;">
        <VoidableUI.Components.select id="select-2" events>
          <select disabled>
            <option>Disabled select</option>
          </select>
        </VoidableUI.Components.select>
        <VoidableUI.Components.select id="select-3" events error="Please select an option">
          <select>
            <option value="">Select an option...</option>
            <option value="a">Option A</option>
            <option value="b">Option B</option>
          </select>
        </VoidableUI.Components.select>
      </div>
    </div>
    <div class="showcase-section">
      <h3>Sizes</h3>
      <div style="display: flex; flex-direction: column; gap: 1rem;">
        <VoidableUI.Components.select id="select-4" events size="sm">
          <select>
            <option>Small</option>
          </select>
        </VoidableUI.Components.select>
        <VoidableUI.Components.select id="select-5" events>
          <select>
            <option>Medium</option>
          </select>
        </VoidableUI.Components.select>
        <VoidableUI.Components.select id="select-6" events size="lg">
          <select>
            <option>Large</option>
          </select>
        </VoidableUI.Components.select>
      </div>
    </div>
    """
  end

  # ---------------------------------------------------------------------------
  # Checkbox
  # ---------------------------------------------------------------------------

  def checkbox(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Default</h3>
      <VoidableUI.Components.checkbox id="checkbox-1" events>Accept terms</VoidableUI.Components.checkbox>
    </div>
    <div class="showcase-section">
      <h3>Checked</h3>
      <VoidableUI.Components.checkbox id="checkbox-2" events checked>Accept terms</VoidableUI.Components.checkbox>
    </div>
    <div class="showcase-section">
      <h3>Indeterminate</h3>
      <VoidableUI.Components.checkbox id="checkbox-3" events indeterminate>Indeterminate</VoidableUI.Components.checkbox>
    </div>
    <div class="showcase-section">
      <h3>Colors</h3>
      <div style="display: flex; gap: 1rem; flex-wrap: wrap;">
        <VoidableUI.Components.checkbox id="checkbox-4" events checked>Default</VoidableUI.Components.checkbox>
        <VoidableUI.Components.checkbox id="checkbox-5" events color="error" checked>Error</VoidableUI.Components.checkbox>
        <VoidableUI.Components.checkbox id="checkbox-6" events color="warning" checked>Warning</VoidableUI.Components.checkbox>
        <VoidableUI.Components.checkbox id="checkbox-7" events color="success" checked>Success</VoidableUI.Components.checkbox>
        <VoidableUI.Components.checkbox id="checkbox-8" events color="info" checked>Info</VoidableUI.Components.checkbox>
        <VoidableUI.Components.checkbox id="checkbox-9" events color="notice" checked>Notice</VoidableUI.Components.checkbox>
      </div>
    </div>
    <div class="showcase-section">
      <h3>Sizes</h3>
      <div style="display: flex; gap: 1rem; align-items: center;">
        <VoidableUI.Components.checkbox id="checkbox-10" events size="sm">Small</VoidableUI.Components.checkbox>
        <VoidableUI.Components.checkbox id="checkbox-11" events>Medium</VoidableUI.Components.checkbox>
        <VoidableUI.Components.checkbox id="checkbox-12" events size="lg">Large</VoidableUI.Components.checkbox>
      </div>
    </div>
    <div class="showcase-section">
      <h3>Disabled</h3>
      <div style="display: flex; gap: 1rem; align-items: center;">
        <VoidableUI.Components.checkbox id="checkbox-13" events disabled>Disabled</VoidableUI.Components.checkbox>
        <VoidableUI.Components.checkbox id="checkbox-14" events disabled checked>Disabled Checked</VoidableUI.Components.checkbox>
      </div>
    </div>
    """
  end

  # ---------------------------------------------------------------------------
  # Radio
  # ---------------------------------------------------------------------------

  def radio(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Group</h3>
      <div style="display: flex; flex-direction: column; gap: 0.5rem;">
        <VoidableUI.Components.radio id="radio-1" events name="group" value="a" checked>Option A</VoidableUI.Components.radio>
        <VoidableUI.Components.radio id="radio-2" events name="group" value="b">Option B</VoidableUI.Components.radio>
        <VoidableUI.Components.radio id="radio-3" events name="group" value="c">Option C</VoidableUI.Components.radio>
      </div>
    </div>
    <div class="showcase-section">
      <h3>Colors</h3>
      <div style="display: flex; gap: 1rem; flex-wrap: wrap;">
        <VoidableUI.Components.radio id="radio-4" events name="colors" value="default" checked>Default</VoidableUI.Components.radio>
        <VoidableUI.Components.radio id="radio-5" events name="colors-err" value="error" color="error" checked>Error</VoidableUI.Components.radio>
        <VoidableUI.Components.radio id="radio-6" events name="colors-warn" value="warning" color="warning" checked>Warning</VoidableUI.Components.radio>
        <VoidableUI.Components.radio id="radio-7" events name="colors-suc" value="success" color="success" checked>Success</VoidableUI.Components.radio>
        <VoidableUI.Components.radio id="radio-8" events name="colors-inf" value="info" color="info" checked>Info</VoidableUI.Components.radio>
        <VoidableUI.Components.radio id="radio-9" events name="colors-not" value="notice" color="notice" checked>Notice</VoidableUI.Components.radio>
      </div>
    </div>
    <div class="showcase-section">
      <h3>Sizes</h3>
      <div style="display: flex; gap: 1rem; align-items: center;">
        <VoidableUI.Components.radio id="radio-10" events name="sizes" value="sm" size="sm">Small</VoidableUI.Components.radio>
        <VoidableUI.Components.radio id="radio-11" events name="sizes" value="md">Medium</VoidableUI.Components.radio>
        <VoidableUI.Components.radio id="radio-12" events name="sizes" value="lg" size="lg">Large</VoidableUI.Components.radio>
      </div>
    </div>
    <div class="showcase-section">
      <h3>Disabled</h3>
      <div style="display: flex; gap: 1rem; align-items: center;">
        <VoidableUI.Components.radio id="radio-13" events name="disabled" value="a" disabled>Disabled</VoidableUI.Components.radio>
        <VoidableUI.Components.radio id="radio-14" events name="disabled" value="b" disabled checked>Disabled Checked</VoidableUI.Components.radio>
      </div>
    </div>
    """
  end

  # ---------------------------------------------------------------------------
  # RadioGroup
  # ---------------------------------------------------------------------------

  def radio_group(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Default (Vertical)</h3>
      <VoidableUI.Components.radio_group id="radio-group-1" events label="Choose an option" name="default" value="a">
        <VoidableUI.Components.radio id="radio-15" events value="a">Option A</VoidableUI.Components.radio>
        <VoidableUI.Components.radio id="radio-16" events value="b">Option B</VoidableUI.Components.radio>
        <VoidableUI.Components.radio id="radio-17" events value="c">Option C</VoidableUI.Components.radio>
      </VoidableUI.Components.radio_group>
    </div>
    <div class="showcase-section">
      <h3>Horizontal Orientation</h3>
      <VoidableUI.Components.radio_group id="radio-group-2" events label="Alignment" name="align" value="left" orientation="horizontal">
        <VoidableUI.Components.radio id="radio-18" events value="left">Left</VoidableUI.Components.radio>
        <VoidableUI.Components.radio id="radio-19" events value="center">Center</VoidableUI.Components.radio>
        <VoidableUI.Components.radio id="radio-20" events value="right">Right</VoidableUI.Components.radio>
      </VoidableUI.Components.radio_group>
    </div>
    <div class="showcase-section">
      <h3>With Disabled Option</h3>
      <VoidableUI.Components.radio_group id="radio-group-3" events label="Plan" name="plan" value="basic">
        <VoidableUI.Components.radio id="radio-21" events value="basic">Basic</VoidableUI.Components.radio>
        <VoidableUI.Components.radio id="radio-22" events value="pro">Pro</VoidableUI.Components.radio>
        <VoidableUI.Components.radio id="radio-23" events value="enterprise" disabled>Enterprise (contact sales)</VoidableUI.Components.radio>
      </VoidableUI.Components.radio_group>
    </div>
    """
  end

  # ---------------------------------------------------------------------------
  # CheckboxGroup
  # ---------------------------------------------------------------------------

  def checkbox_group(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Default (Vertical)</h3>
      <VoidableUI.Components.checkbox_group id="checkbox-group-1" events label="Options">
        <VoidableUI.Components.checkbox id="checkbox-15" events value="a">Option A</VoidableUI.Components.checkbox>
        <VoidableUI.Components.checkbox id="checkbox-16" events value="b">Option B</VoidableUI.Components.checkbox>
        <VoidableUI.Components.checkbox id="checkbox-17" events value="c">Option C</VoidableUI.Components.checkbox>
      </VoidableUI.Components.checkbox_group>
    </div>
    <div class="showcase-section">
      <h3>Horizontal Orientation</h3>
      <VoidableUI.Components.checkbox_group id="checkbox-group-2" events label="Flavors" orientation="horizontal">
        <VoidableUI.Components.checkbox id="checkbox-18" events value="vanilla">Vanilla</VoidableUI.Components.checkbox>
        <VoidableUI.Components.checkbox id="checkbox-19" events value="chocolate">Chocolate</VoidableUI.Components.checkbox>
        <VoidableUI.Components.checkbox id="checkbox-20" events value="strawberry">Strawberry</VoidableUI.Components.checkbox>
      </VoidableUI.Components.checkbox_group>
    </div>
    <div class="showcase-section">
      <h3>Pre-Selected</h3>
      <VoidableUI.Components.checkbox_group id="checkbox-group-3" events label="Permissions">
        <VoidableUI.Components.checkbox id="checkbox-21" events value="read" checked>Read</VoidableUI.Components.checkbox>
        <VoidableUI.Components.checkbox id="checkbox-22" events value="write">Write</VoidableUI.Components.checkbox>
        <VoidableUI.Components.checkbox id="checkbox-23" events value="delete" checked>Delete</VoidableUI.Components.checkbox>
      </VoidableUI.Components.checkbox_group>
    </div>
    <div class="showcase-section">
      <h3>With Disabled</h3>
      <VoidableUI.Components.checkbox_group id="checkbox-group-4" events label="Status">
        <VoidableUI.Components.checkbox id="checkbox-24" events value="active" checked>Active</VoidableUI.Components.checkbox>
        <VoidableUI.Components.checkbox id="checkbox-25" events value="pending" disabled>Pending</VoidableUI.Components.checkbox>
        <VoidableUI.Components.checkbox id="checkbox-26" events value="archived">Archived</VoidableUI.Components.checkbox>
      </VoidableUI.Components.checkbox_group>
    </div>
    """
  end

  # ---------------------------------------------------------------------------
  # Combobox
  # ---------------------------------------------------------------------------

  def combobox(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Default</h3>
      <VoidableUI.Components.combobox id="combobox-1" events placeholder="Select a framework...">
        <void-combobox-content>
          <VoidableUI.Components.option value="react">React</VoidableUI.Components.option>
          <VoidableUI.Components.option value="vue">Vue</VoidableUI.Components.option>
          <VoidableUI.Components.option value="svelte">Svelte</VoidableUI.Components.option>
          <VoidableUI.Components.option value="angular">Angular</VoidableUI.Components.option>
          <VoidableUI.Components.option value="solid">Solid</VoidableUI.Components.option>
          <VoidableUI.Components.option value="lit">Lit</VoidableUI.Components.option>
        </void-combobox-content>
      </VoidableUI.Components.combobox>
    </div>
    <div class="showcase-section">
      <h3>States</h3>
      <div style="display: flex; flex-direction: column; gap: 1rem;">
        <VoidableUI.Components.combobox id="combobox-2" events placeholder="Disabled" disabled>
          <void-combobox-content>
            <VoidableUI.Components.option value="react">React</VoidableUI.Components.option>
            <VoidableUI.Components.option value="vue">Vue</VoidableUI.Components.option>
          </void-combobox-content>
        </VoidableUI.Components.combobox>
        <VoidableUI.Components.combobox id="combobox-3" events placeholder="With error" error="Please select an option">
          <void-combobox-content>
            <VoidableUI.Components.option value="react">React</VoidableUI.Components.option>
            <VoidableUI.Components.option value="vue">Vue</VoidableUI.Components.option>
          </void-combobox-content>
        </VoidableUI.Components.combobox>
      </div>
    </div>
    <div class="showcase-section">
      <h3>Sizes</h3>
      <div style="display: flex; flex-direction: column; gap: 1rem;">
        <VoidableUI.Components.combobox id="combobox-4" events size="sm" placeholder="Small">
          <void-combobox-content>
            <VoidableUI.Components.option value="a">Option A</VoidableUI.Components.option>
            <VoidableUI.Components.option value="b">Option B</VoidableUI.Components.option>
            <VoidableUI.Components.option value="c">Option C</VoidableUI.Components.option>
          </void-combobox-content>
        </VoidableUI.Components.combobox>
        <VoidableUI.Components.combobox id="combobox-5" events placeholder="Medium">
          <void-combobox-content>
            <VoidableUI.Components.option value="a">Option A</VoidableUI.Components.option>
            <VoidableUI.Components.option value="b">Option B</VoidableUI.Components.option>
            <VoidableUI.Components.option value="c">Option C</VoidableUI.Components.option>
          </void-combobox-content>
        </VoidableUI.Components.combobox>
        <VoidableUI.Components.combobox id="combobox-6" events size="lg" placeholder="Large">
          <void-combobox-content>
            <VoidableUI.Components.option value="a">Option A</VoidableUI.Components.option>
            <VoidableUI.Components.option value="b">Option B</VoidableUI.Components.option>
            <VoidableUI.Components.option value="c">Option C</VoidableUI.Components.option>
          </void-combobox-content>
        </VoidableUI.Components.combobox>
      </div>
    </div>
    """
  end

  # ---------------------------------------------------------------------------
  # Multiselect
  # ---------------------------------------------------------------------------

  def multiselect(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Default</h3>
      <VoidableUI.Components.multiselect id="multiselect-1" events placeholder="Select frameworks...">
        <void-multiselect-content>
          <VoidableUI.Components.option value="react">React</VoidableUI.Components.option>
          <VoidableUI.Components.option value="vue">Vue</VoidableUI.Components.option>
          <VoidableUI.Components.option value="svelte">Svelte</VoidableUI.Components.option>
          <VoidableUI.Components.option value="angular">Angular</VoidableUI.Components.option>
          <VoidableUI.Components.option value="solid">Solid</VoidableUI.Components.option>
          <VoidableUI.Components.option value="lit">Lit</VoidableUI.Components.option>
        </void-multiselect-content>
      </VoidableUI.Components.multiselect>
    </div>
    <div class="showcase-section">
      <h3>Preselected</h3>
      <VoidableUI.Components.multiselect id="multiselect-2" events placeholder="Select frameworks...">
        <void-multiselect-content>
          <VoidableUI.Components.option value="react" selected>React</VoidableUI.Components.option>
          <VoidableUI.Components.option value="vue" selected>Vue</VoidableUI.Components.option>
          <VoidableUI.Components.option value="svelte" selected>Svelte</VoidableUI.Components.option>
          <VoidableUI.Components.option value="angular">Angular</VoidableUI.Components.option>
          <VoidableUI.Components.option value="solid">Solid</VoidableUI.Components.option>
          <VoidableUI.Components.option value="lit">Lit</VoidableUI.Components.option>
        </void-multiselect-content>
      </VoidableUI.Components.multiselect>
    </div>
    <div class="showcase-section">
      <h3>States</h3>
      <div style="display: flex; flex-direction: column; gap: 1rem;">
        <VoidableUI.Components.multiselect id="multiselect-3" events placeholder="Disabled" disabled>
          <void-multiselect-content>
            <VoidableUI.Components.option value="react">React</VoidableUI.Components.option>
            <VoidableUI.Components.option value="vue">Vue</VoidableUI.Components.option>
          </void-multiselect-content>
        </VoidableUI.Components.multiselect>
        <VoidableUI.Components.multiselect id="multiselect-4" events placeholder="With error" error="Please select at least one option">
          <void-multiselect-content>
            <VoidableUI.Components.option value="react">React</VoidableUI.Components.option>
            <VoidableUI.Components.option value="vue">Vue</VoidableUI.Components.option>
          </void-multiselect-content>
        </VoidableUI.Components.multiselect>
      </div>
    </div>
    <div class="showcase-section">
      <h3>Sizes</h3>
      <div style="display: flex; flex-direction: column; gap: 1rem;">
        <VoidableUI.Components.multiselect id="multiselect-5" events size="sm" placeholder="Small">
          <void-multiselect-content>
            <VoidableUI.Components.option value="a">Option A</VoidableUI.Components.option>
            <VoidableUI.Components.option value="b">Option B</VoidableUI.Components.option>
          </void-multiselect-content>
        </VoidableUI.Components.multiselect>
        <VoidableUI.Components.multiselect id="multiselect-6" events placeholder="Medium">
          <void-multiselect-content>
            <VoidableUI.Components.option value="a">Option A</VoidableUI.Components.option>
            <VoidableUI.Components.option value="b">Option B</VoidableUI.Components.option>
          </void-multiselect-content>
        </VoidableUI.Components.multiselect>
        <VoidableUI.Components.multiselect id="multiselect-7" events size="lg" placeholder="Large">
          <void-multiselect-content>
            <VoidableUI.Components.option value="a">Option A</VoidableUI.Components.option>
            <VoidableUI.Components.option value="b">Option B</VoidableUI.Components.option>
          </void-multiselect-content>
        </VoidableUI.Components.multiselect>
      </div>
    </div>
    """
  end

  # ---------------------------------------------------------------------------
  # Slider
  # ---------------------------------------------------------------------------

  def slider(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Default</h3>
      <VoidableUI.Components.slider id="slider-1" events value={50} min={0} max={100} />
    </div>
    <div class="showcase-section">
      <h3>With Value Display</h3>
      <VoidableUI.Components.slider id="slider-2" events value={65} min={0} max={100} show_value />
    </div>
    <div class="showcase-section">
      <h3>With Step</h3>
      <VoidableUI.Components.slider id="slider-3" events value={5} min={0} max={10} step={1} show_value />
    </div>
    <div class="showcase-section">
      <h3>Disabled</h3>
      <VoidableUI.Components.slider id="slider-4" events value={35} min={0} max={100} disabled show_value />
    </div>
    <div class="showcase-section">
      <h3>Sizes</h3>
      <div style="display: flex; flex-direction: column; gap: 1.5rem;">
        <VoidableUI.Components.slider id="slider-5" events size="sm" value={40} min={0} max={100} show_value />
        <VoidableUI.Components.slider id="slider-6" events value={50} min={0} max={100} show_value />
        <VoidableUI.Components.slider id="slider-7" events size="lg" value={60} min={0} max={100} show_value />
      </div>
    </div>
    """
  end

  # ---------------------------------------------------------------------------
  # FileUpload
  # ---------------------------------------------------------------------------

  def file_upload(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Default</h3>
      <VoidableUI.Components.file_upload id="file-upload-1" events />
    </div>
    <div class="showcase-section">
      <h3>Multiple Files</h3>
      <VoidableUI.Components.file_upload id="file-upload-2" events multiple />
    </div>
    <div class="showcase-section">
      <h3>Accept Images</h3>
      <VoidableUI.Components.file_upload id="file-upload-3" events accept="image/*" multiple />
    </div>
    <div class="showcase-section">
      <h3>States</h3>
      <div style="display: flex; flex-direction: column; gap: 1rem;">
        <VoidableUI.Components.file_upload id="file-upload-4" events disabled />
        <VoidableUI.Components.file_upload id="file-upload-5" events error="File upload failed. Please try again." />
      </div>
    </div>
    """
  end

  # ---------------------------------------------------------------------------
  # Switch
  # ---------------------------------------------------------------------------

  def switch(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Default (Off)</h3>
      <VoidableUI.Components.switch id="switch-1" events />
    </div>
    <div class="showcase-section">
      <h3>Checked (On)</h3>
      <VoidableUI.Components.switch id="switch-2" events checked />
    </div>
    <div class="showcase-section">
      <h3>Colors</h3>
      <div style="display: flex; gap: 1rem; flex-wrap: wrap;">
        <VoidableUI.Components.switch id="switch-3" events checked />
        <VoidableUI.Components.switch id="switch-4" events color="error" checked />
        <VoidableUI.Components.switch id="switch-5" events color="warning" checked />
        <VoidableUI.Components.switch id="switch-6" events color="success" checked />
        <VoidableUI.Components.switch id="switch-7" events color="info" checked />
        <VoidableUI.Components.switch id="switch-8" events color="notice" checked />
      </div>
    </div>
    <div class="showcase-section">
      <h3>Sizes</h3>
      <div style="display: flex; gap: 1rem; align-items: center;">
        <VoidableUI.Components.switch id="switch-9" events size="sm" />
        <VoidableUI.Components.switch id="switch-10" events />
        <VoidableUI.Components.switch id="switch-11" events size="lg" />
      </div>
    </div>
    <div class="showcase-section">
      <h3>Disabled</h3>
      <div style="display: flex; gap: 1rem; align-items: center;">
        <VoidableUI.Components.switch id="switch-12" events disabled />
        <VoidableUI.Components.switch id="switch-13" events disabled checked />
      </div>
    </div>
    """
  end

  # ---------------------------------------------------------------------------
  # ComposeInput
  # ---------------------------------------------------------------------------

  def compose_input(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Default</h3>
      <VoidableUI.Components.compose_input id="compose-input-1" events placeholder="Type a message..." />
    </div>
    <div class="showcase-section">
      <h3>With Max Length</h3>
      <VoidableUI.Components.compose_input id="compose-input-2" events placeholder="Max 100 characters..." maxlength={100} />
    </div>
    <div class="showcase-section">
      <h3>Custom Placeholder</h3>
      <VoidableUI.Components.compose_input id="compose-input-3" events placeholder="Ask anything..." />
    </div>
    <div class="showcase-section">
      <h3>Disabled</h3>
      <VoidableUI.Components.compose_input id="compose-input-4" events placeholder="Cannot send messages" disabled />
    </div>
    """
  end
end
