defmodule DemoWeb.UIShowcases do
  @moduledoc """
  Storybook-style showcase functions for interactive VoidableUI components.

  Each public function is a Phoenix function component that renders examples
  of a component with various prop combinations. These are intended to be
  embedded in demo pages to visualize all available variants at a glance.
  """

  use Phoenix.Component

  # ---------------------------------------------------------------------------
  # Button
  # ---------------------------------------------------------------------------

  def button(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Default</h3>
      <div class="showcase-row">
        <VoidableUI.Components.button id="button-1" events>Default</VoidableUI.Components.button>
      </div>
    </div>
    <div class="showcase-section">
      <h3>Filled Variant</h3>
      <div class="showcase-row">
        <VoidableUI.Components.button id="button-2" events variant="filled">Filled</VoidableUI.Components.button>
      </div>
    </div>
    <div class="showcase-section">
      <h3>Colors</h3>
      <div class="showcase-row">
        <VoidableUI.Components.button id="button-3" events>Default</VoidableUI.Components.button>
        <VoidableUI.Components.button id="button-4" events color="error">Error</VoidableUI.Components.button>
        <VoidableUI.Components.button id="button-5" events color="warning">Warning</VoidableUI.Components.button>
        <VoidableUI.Components.button id="button-6" events color="success">Success</VoidableUI.Components.button>
        <VoidableUI.Components.button id="button-7" events color="info">Info</VoidableUI.Components.button>
        <VoidableUI.Components.button id="button-8" events color="notice">Notice</VoidableUI.Components.button>
      </div>
    </div>
    <div class="showcase-section">
      <h3>Colors (Filled)</h3>
      <div class="showcase-row">
        <VoidableUI.Components.button id="button-9" events variant="filled">Default</VoidableUI.Components.button>
        <VoidableUI.Components.button id="button-10" events variant="filled" color="error">Error</VoidableUI.Components.button>
        <VoidableUI.Components.button id="button-11" events variant="filled" color="warning">Warning</VoidableUI.Components.button>
        <VoidableUI.Components.button id="button-12" events variant="filled" color="success">Success</VoidableUI.Components.button>
        <VoidableUI.Components.button id="button-13" events variant="filled" color="info">Info</VoidableUI.Components.button>
        <VoidableUI.Components.button id="button-14" events variant="filled" color="notice">Notice</VoidableUI.Components.button>
      </div>
    </div>
    <div class="showcase-section">
      <h3>Sizes</h3>
      <div class="showcase-row">
        <VoidableUI.Components.button id="button-15" events size="sm">Small</VoidableUI.Components.button>
        <VoidableUI.Components.button id="button-16" events>Medium</VoidableUI.Components.button>
        <VoidableUI.Components.button id="button-17" events size="lg">Large</VoidableUI.Components.button>
      </div>
    </div>
    <div class="showcase-section">
      <h3>Disabled</h3>
      <div class="showcase-row">
        <VoidableUI.Components.button id="button-18" events disabled>Disabled Outline</VoidableUI.Components.button>
        <VoidableUI.Components.button id="button-19" events variant="filled" disabled>Disabled Filled</VoidableUI.Components.button>
        <VoidableUI.Components.button id="button-20" events color="error" disabled>Disabled Error</VoidableUI.Components.button>
      </div>
    </div>
    """
  end

  # ---------------------------------------------------------------------------
  # Alert
  # ---------------------------------------------------------------------------

  def alert(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Colors</h3>
      <div style="display: flex; flex-direction: column; gap: 0.75rem;">
        <VoidableUI.Components.alert id="alert-1" events>
          <void-alert-description>Default -- general-purpose status message.</void-alert-description>
        </VoidableUI.Components.alert>
        <VoidableUI.Components.alert id="alert-2" events color="error">
          <void-alert-description>Error -- something went wrong and needs attention.</void-alert-description>
        </VoidableUI.Components.alert>
        <VoidableUI.Components.alert id="alert-3" events color="warning">
          <void-alert-description>Warning -- proceed with caution.</void-alert-description>
        </VoidableUI.Components.alert>
        <VoidableUI.Components.alert id="alert-4" events color="success">
          <void-alert-description>Success -- the operation completed successfully.</void-alert-description>
        </VoidableUI.Components.alert>
        <VoidableUI.Components.alert id="alert-5" events color="info">
          <void-alert-description>Info -- here is some useful information.</void-alert-description>
        </VoidableUI.Components.alert>
        <VoidableUI.Components.alert id="alert-6" events color="notice">
          <void-alert-description>Notice -- a routine notification for your awareness.</void-alert-description>
        </VoidableUI.Components.alert>
      </div>
    </div>
    <div class="showcase-section">
      <h3>Filled Variant</h3>
      <div style="display: flex; flex-direction: column; gap: 0.75rem;">
        <VoidableUI.Components.alert id="alert-7" events variant="filled">
          <void-alert-description>Default filled alert.</void-alert-description>
        </VoidableUI.Components.alert>
        <VoidableUI.Components.alert id="alert-8" events variant="filled" color="error">
          <void-alert-description>Error filled alert.</void-alert-description>
        </VoidableUI.Components.alert>
        <VoidableUI.Components.alert id="alert-9" events variant="filled" color="warning">
          <void-alert-description>Warning filled alert.</void-alert-description>
        </VoidableUI.Components.alert>
        <VoidableUI.Components.alert id="alert-10" events variant="filled" color="success">
          <void-alert-description>Success filled alert.</void-alert-description>
        </VoidableUI.Components.alert>
        <VoidableUI.Components.alert id="alert-11" events variant="filled" color="info">
          <void-alert-description>Info filled alert.</void-alert-description>
        </VoidableUI.Components.alert>
        <VoidableUI.Components.alert id="alert-12" events variant="filled" color="notice">
          <void-alert-description>Notice filled alert.</void-alert-description>
        </VoidableUI.Components.alert>
      </div>
    </div>
    <div class="showcase-section">
      <h3>Dismissible</h3>
      <div style="display: flex; flex-direction: column; gap: 0.75rem;">
        <VoidableUI.Components.alert id="alert-13" events color="info">
          <void-alert-description>This alert can be dismissed. Click the close button.</void-alert-description>
          <void-alert-close><button type="button" aria-label="Dismiss">&times;</button></void-alert-close>
        </VoidableUI.Components.alert>
        <VoidableUI.Components.alert id="alert-14" events color="success">
          <void-alert-description>Your changes have been saved successfully.</void-alert-description>
          <void-alert-close><button type="button" aria-label="Dismiss">&times;</button></void-alert-close>
        </VoidableUI.Components.alert>
        <VoidableUI.Components.alert id="alert-15" events color="error">
          <void-alert-description>Failed to submit the form. Please try again.</void-alert-description>
          <void-alert-close><button type="button" aria-label="Dismiss">&times;</button></void-alert-close>
        </VoidableUI.Components.alert>
      </div>
    </div>
    """
  end

  # ---------------------------------------------------------------------------
  # Tag
  # ---------------------------------------------------------------------------

  def tag(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Default</h3>
      <div class="showcase-row">
        <VoidableUI.Components.tag id="tag-1" events>Default Tag</VoidableUI.Components.tag>
      </div>
    </div>
    <div class="showcase-section">
      <h3>Colors</h3>
      <div class="showcase-row">
        <VoidableUI.Components.tag id="tag-2" events>Default</VoidableUI.Components.tag>
        <VoidableUI.Components.tag id="tag-3" events color="error">Error</VoidableUI.Components.tag>
        <VoidableUI.Components.tag id="tag-4" events color="warning">Warning</VoidableUI.Components.tag>
        <VoidableUI.Components.tag id="tag-5" events color="success">Success</VoidableUI.Components.tag>
        <VoidableUI.Components.tag id="tag-6" events color="info">Info</VoidableUI.Components.tag>
        <VoidableUI.Components.tag id="tag-7" events color="notice">Notice</VoidableUI.Components.tag>
      </div>
    </div>
    <div class="showcase-section">
      <h3>Sizes</h3>
      <div class="showcase-row">
        <VoidableUI.Components.tag id="tag-8" events size="sm">Small</VoidableUI.Components.tag>
        <VoidableUI.Components.tag id="tag-9" events>Medium</VoidableUI.Components.tag>
        <VoidableUI.Components.tag id="tag-10" events size="lg">Large</VoidableUI.Components.tag>
      </div>
    </div>
    <div class="showcase-section">
      <h3>Removable</h3>
      <div class="showcase-row">
        <VoidableUI.Components.tag id="tag-11" events removable>Default</VoidableUI.Components.tag>
        <VoidableUI.Components.tag id="tag-12" events color="error" removable>Error</VoidableUI.Components.tag>
        <VoidableUI.Components.tag id="tag-13" events color="warning" removable>Warning</VoidableUI.Components.tag>
        <VoidableUI.Components.tag id="tag-14" events color="success" removable>Success</VoidableUI.Components.tag>
        <VoidableUI.Components.tag id="tag-15" events color="info" removable>Info</VoidableUI.Components.tag>
        <VoidableUI.Components.tag id="tag-16" events color="notice" removable>Notice</VoidableUI.Components.tag>
      </div>
    </div>
    """
  end

  # ---------------------------------------------------------------------------
  # Dialog
  # ---------------------------------------------------------------------------

  def dialog(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Default</h3>
      <p>Dialogs are shown inline for demo purposes. In practice, they overlay the page.</p>
      <VoidableUI.Components.dialog id="dialog-1" events open>
        <void-dialog-title>Confirm Action</void-dialog-title>
        <void-dialog-body>
          <p>Are you sure you want to proceed? This action cannot be undone.</p>
        </void-dialog-body>
      </VoidableUI.Components.dialog>
    </div>
    <div class="showcase-section">
      <h3>Sizes (code examples)</h3>
      <p>Only one dialog is shown open to avoid overlapping. Available sizes: sm, md, lg.</p>
      <div class="showcase-code">
        <pre><code>&lt;VoidableUI.Components.dialog heading="Small Dialog" size="sm" open&gt;
  &lt;p&gt;This is a small dialog (24rem max-width).&lt;/p&gt;
&lt;/VoidableUI.Components.dialog&gt;

&lt;VoidableUI.Components.dialog heading="Medium Dialog" size="md" open&gt;
  &lt;p&gt;This is a medium dialog (32rem max-width).&lt;/p&gt;
&lt;/VoidableUI.Components.dialog&gt;

&lt;VoidableUI.Components.dialog heading="Large Dialog" size="lg" open&gt;
  &lt;p&gt;This is a large dialog (48rem max-width).&lt;/p&gt;
&lt;/VoidableUI.Components.dialog&gt;

&lt;VoidableUI.Components.dialog heading="Required Action" hide_close open&gt;
  &lt;p&gt;This dialog cannot be dismissed.&lt;/p&gt;
&lt;/VoidableUI.Components.dialog&gt;</code></pre>
      </div>
    </div>
    """
  end

  # ---------------------------------------------------------------------------
  # Drawer
  # ---------------------------------------------------------------------------

  def drawer(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Default (Right Side)</h3>
      <p>Only one drawer is shown open to avoid layout issues. Drawers slide in from the specified side.</p>
      <VoidableUI.Components.drawer id="drawer-1" events side="right" open>
        <void-drawer-title>Settings</void-drawer-title>
        <void-drawer-body>
          <p>Drawer content goes here. Use drawers for secondary navigation, settings panels, or detail views.</p>
        </void-drawer-body>
      </VoidableUI.Components.drawer>
    </div>
    <div class="showcase-section">
      <h3>Other Variants (code examples)</h3>
      <p>Available sides: left, right, top, bottom. Available sizes: sm, md, lg.</p>
      <div class="showcase-code">
        <pre><code>&lt;VoidableUI.Components.drawer heading="Navigation" side="left" open&gt;
  &lt;p&gt;Left-side navigation drawer.&lt;/p&gt;
&lt;/VoidableUI.Components.drawer&gt;

&lt;VoidableUI.Components.drawer heading="Search" side="top" open&gt;
  &lt;p&gt;Top drawer for search.&lt;/p&gt;
&lt;/VoidableUI.Components.drawer&gt;

&lt;VoidableUI.Components.drawer heading="Actions" side="bottom" size="sm" open&gt;
  &lt;p&gt;Bottom drawer with sm size.&lt;/p&gt;
&lt;/VoidableUI.Components.drawer&gt;

&lt;VoidableUI.Components.drawer heading="Required Step" side="right" hide_close open&gt;
  &lt;p&gt;This drawer cannot be dismissed.&lt;/p&gt;
&lt;/VoidableUI.Components.drawer&gt;</code></pre>
      </div>
    </div>
    """
  end

  # ---------------------------------------------------------------------------
  # Popover
  # ---------------------------------------------------------------------------

  def popover(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Default</h3>
      <p>Click the button to toggle the popover.</p>
      <div class="showcase-row" style="padding: 4rem;">
        <VoidableUI.Components.popover id="popover-1" events>
          <void-popover-trigger><VoidableUI.Components.button id="button-21" events>Open Popover</VoidableUI.Components.button></void-popover-trigger>
          <void-popover-content>
            <div>
              <p style="margin: 0 0 0.5rem;">Popover content</p>
              <p style="margin: 0; opacity: 0.7;">Click outside or press Escape to close.</p>
            </div>
          </void-popover-content>
        </VoidableUI.Components.popover>
      </div>
    </div>
    <div class="showcase-section">
      <h3>Positions</h3>
      <div class="showcase-row" style="padding: 6rem; gap: 1.5rem;">
        <VoidableUI.Components.popover id="popover-2" events side="top">
          <void-popover-trigger><VoidableUI.Components.button id="button-22" events>Top</VoidableUI.Components.button></void-popover-trigger>
          <void-popover-content>
            <div>Opens above</div>
          </void-popover-content>
        </VoidableUI.Components.popover>
        <VoidableUI.Components.popover id="popover-3" events side="bottom">
          <void-popover-trigger><VoidableUI.Components.button id="button-23" events>Bottom</VoidableUI.Components.button></void-popover-trigger>
          <void-popover-content>
            <div>Opens below</div>
          </void-popover-content>
        </VoidableUI.Components.popover>
        <VoidableUI.Components.popover id="popover-4" events side="left">
          <void-popover-trigger><VoidableUI.Components.button id="button-24" events>Left</VoidableUI.Components.button></void-popover-trigger>
          <void-popover-content>
            <div>Opens to the left</div>
          </void-popover-content>
        </VoidableUI.Components.popover>
        <VoidableUI.Components.popover id="popover-5" events side="right">
          <void-popover-trigger><VoidableUI.Components.button id="button-25" events>Right</VoidableUI.Components.button></void-popover-trigger>
          <void-popover-content>
            <div>Opens to the right</div>
          </void-popover-content>
        </VoidableUI.Components.popover>
      </div>
    </div>
    """
  end

  # ---------------------------------------------------------------------------
  # Toast
  # ---------------------------------------------------------------------------

  def toast(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Colors</h3>
      <p>Toast notifications with different color tones.</p>
      <div style="display: flex; flex-direction: column; gap: 0.75rem;">
        <VoidableUI.Components.toast id="toast-1" events color="success">
          <void-toast-title>Success!</void-toast-title>
          <void-toast-description>Your changes have been saved.</void-toast-description>
        </VoidableUI.Components.toast>
        <VoidableUI.Components.toast id="toast-2" events color="error">
          <void-toast-title>Error</void-toast-title>
          <void-toast-description>Something went wrong. Please try again.</void-toast-description>
        </VoidableUI.Components.toast>
        <VoidableUI.Components.toast id="toast-3" events color="warning">
          <void-toast-title>Warning</void-toast-title>
          <void-toast-description>Your session will expire soon.</void-toast-description>
        </VoidableUI.Components.toast>
        <VoidableUI.Components.toast id="toast-4" events color="info">
          <void-toast-description>A simple informational notification.</void-toast-description>
        </VoidableUI.Components.toast>
      </div>
    </div>
    """
  end

  # ---------------------------------------------------------------------------
  # Tabs
  # ---------------------------------------------------------------------------

  def tabs(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Default</h3>
      <VoidableUI.Components.tabs id="tabs-1" events value="one">
        <void-tabs-list>
          <void-tabs-trigger value="one">First</void-tabs-trigger>
          <void-tabs-trigger value="two">Second</void-tabs-trigger>
          <void-tabs-trigger value="three">Third</void-tabs-trigger>
        </void-tabs-list>
        <void-tabs-content value="one">
          <p>Content 1</p>
        </void-tabs-content>
        <void-tabs-content value="two">
          <p>Content 2</p>
        </void-tabs-content>
        <void-tabs-content value="three">
          <p>Content 3</p>
        </void-tabs-content>
      </VoidableUI.Components.tabs>
    </div>
    <div class="showcase-section">
      <h3>Sizes</h3>
      <p>Small tabs:</p>
      <VoidableUI.Components.tabs id="tabs-2" events value="a" size="sm">
        <void-tabs-list>
          <void-tabs-trigger value="a">Alpha</void-tabs-trigger>
          <void-tabs-trigger value="b">Beta</void-tabs-trigger>
        </void-tabs-list>
        <void-tabs-content value="a">
          <p>Small tab A</p>
        </void-tabs-content>
        <void-tabs-content value="b">
          <p>Small tab B</p>
        </void-tabs-content>
      </VoidableUI.Components.tabs>
      <p>Medium tabs:</p>
      <VoidableUI.Components.tabs id="tabs-3" events value="a">
        <void-tabs-list>
          <void-tabs-trigger value="a">Alpha</void-tabs-trigger>
          <void-tabs-trigger value="b">Beta</void-tabs-trigger>
        </void-tabs-list>
        <void-tabs-content value="a">
          <p>Medium tab A</p>
        </void-tabs-content>
        <void-tabs-content value="b">
          <p>Medium tab B</p>
        </void-tabs-content>
      </VoidableUI.Components.tabs>
      <p>Large tabs:</p>
      <VoidableUI.Components.tabs id="tabs-4" events value="a" size="lg">
        <void-tabs-list>
          <void-tabs-trigger value="a">Alpha</void-tabs-trigger>
          <void-tabs-trigger value="b">Beta</void-tabs-trigger>
        </void-tabs-list>
        <void-tabs-content value="a">
          <p>Large tab A</p>
        </void-tabs-content>
        <void-tabs-content value="b">
          <p>Large tab B</p>
        </void-tabs-content>
      </VoidableUI.Components.tabs>
    </div>
    <div class="showcase-section">
      <h3>With Rich Content</h3>
      <VoidableUI.Components.tabs id="tabs-5" events value="overview">
        <void-tabs-list>
          <void-tabs-trigger value="overview">Overview</void-tabs-trigger>
          <void-tabs-trigger value="api">API</void-tabs-trigger>
          <void-tabs-trigger value="examples">Examples</void-tabs-trigger>
        </void-tabs-list>
        <void-tabs-content value="overview">
          <p>This is the overview panel with some content about the component.</p>
        </void-tabs-content>
        <void-tabs-content value="api">
          <p>API reference documentation goes here.</p>
        </void-tabs-content>
        <void-tabs-content value="examples">
          <p>Code examples and usage patterns are shown here.</p>
        </void-tabs-content>
      </VoidableUI.Components.tabs>
    </div>
    """
  end

  # ---------------------------------------------------------------------------
  # Accordion Item
  # ---------------------------------------------------------------------------

  def accordion_item(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Default</h3>
      <VoidableUI.Components.accordion>
        <VoidableUI.Components.accordion_item id="accordion-item-1" events open>
          <void-accordion-trigger>What is Voidable UI?</void-accordion-trigger>
          <void-accordion-content>
            <p style="margin: 0;">Voidable UI is a design system built with Lit web components. It uses Light DOM for seamless CSS integration.</p>
          </void-accordion-content>
        </VoidableUI.Components.accordion_item>
        <VoidableUI.Components.accordion_item id="accordion-item-2" events>
          <void-accordion-trigger>How do I install it?</void-accordion-trigger>
          <void-accordion-content>
            <p style="margin: 0 0 8px;">Install via npm:</p>
            <code>npm install @voidable/ui @voidable/theme</code>
          </void-accordion-content>
        </VoidableUI.Components.accordion_item>
        <VoidableUI.Components.accordion_item id="accordion-item-3" events>
          <void-accordion-trigger>Is it accessible?</void-accordion-trigger>
          <void-accordion-content>
            <p style="margin: 0;">Yes. All components use proper ARIA attributes, keyboard navigation, and focus management.</p>
          </void-accordion-content>
        </VoidableUI.Components.accordion_item>
      </VoidableUI.Components.accordion>
    </div>
    <div class="showcase-section">
      <h3>Multiple Open (with multiple attribute)</h3>
      <VoidableUI.Components.accordion multiple>
        <VoidableUI.Components.accordion_item id="accordion-item-4" events open>
          <void-accordion-trigger>Section A</void-accordion-trigger>
          <void-accordion-content>
            Content for section A. Multiple sections can be open at once.
          </void-accordion-content>
        </VoidableUI.Components.accordion_item>
        <VoidableUI.Components.accordion_item id="accordion-item-5" events open>
          <void-accordion-trigger>Section B</void-accordion-trigger>
          <void-accordion-content>
            Content for section B. This is also open simultaneously.
          </void-accordion-content>
        </VoidableUI.Components.accordion_item>
      </VoidableUI.Components.accordion>
    </div>
    """
  end

  # ---------------------------------------------------------------------------
  # Pagination
  # ---------------------------------------------------------------------------

  def pagination(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Default</h3>
      <VoidableUI.Components.pagination id="pagination-1" events total={20} value={6} />
    </div>
    <div class="showcase-section">
      <h3>Sizes</h3>
      <p>Small:</p>
      <VoidableUI.Components.pagination id="pagination-2" events total={20} value={6} size="sm" />
      <p>Medium:</p>
      <VoidableUI.Components.pagination id="pagination-3" events total={20} value={6} />
      <p>Large:</p>
      <VoidableUI.Components.pagination id="pagination-4" events total={20} value={6} size="lg" />
    </div>
    <div class="showcase-section">
      <h3>Few Pages</h3>
      <VoidableUI.Components.pagination id="pagination-5" events total={5} value={3} />
    </div>
    <div class="showcase-section">
      <h3>Wide Siblings</h3>
      <VoidableUI.Components.pagination id="pagination-6" events total={20} value={10} siblings={3} />
    </div>
    """
  end

  # ---------------------------------------------------------------------------
  # Hamburger
  # ---------------------------------------------------------------------------

  def hamburger(assigns) do
    ~H"""
    <div class="showcase-section">
      <h3>Default (Inactive)</h3>
      <div class="showcase-row">
        <VoidableUI.Components.hamburger id="hamburger-1" events />
      </div>
    </div>
    <div class="showcase-section">
      <h3>Active</h3>
      <div class="showcase-row">
        <VoidableUI.Components.hamburger id="hamburger-2" events open />
      </div>
    </div>
    <div class="showcase-section">
      <h3>Sizes</h3>
      <div class="showcase-row">
        <VoidableUI.Components.hamburger id="hamburger-3" events size="sm" />
        <VoidableUI.Components.hamburger id="hamburger-4" events />
        <VoidableUI.Components.hamburger id="hamburger-5" events size="lg" />
      </div>
    </div>
    <div class="showcase-section">
      <h3>Sizes (Active)</h3>
      <div class="showcase-row">
        <VoidableUI.Components.hamburger id="hamburger-6" events size="sm" open />
        <VoidableUI.Components.hamburger id="hamburger-7" events open />
        <VoidableUI.Components.hamburger id="hamburger-8" events size="lg" open />
      </div>
    </div>
    """
  end
end
