<div @if ($polling) wire:poll.100ms="tick" @endif style="display: grid; gap: 1.5rem; max-width: 900px">
    <h1>Livewire lab</h1>
    <nav style="display: flex; gap: 1rem">
        <a href="/lab/two" wire:navigate id="to-two">Page two</a>
    </nav>

    <section style="display: flex; gap: 1rem; align-items: center; flex-wrap: wrap">
        <span id="version">Server version {{ $v }}</span>
        <span id="ticks">Ticks {{ $ticks }}</span>
        <button id="bump" type="button" wire:click="bump">Bump</button>
        <button id="server-sets" type="button" wire:click="serverSets">Server sets values</button>
        <button id="poll-on" type="button" wire:click="startPolling">Start polling</button>
        <button id="poll-off" type="button" wire:click="stopPolling">Stop polling</button>
    </section>

    <form id="f" wire:submit="save" style="display: grid; gap: 1rem">
        <void-field label="Full name">
            <void-input id="i-name" name="user[name]" x-void-on:void-input="$wire.set('user.name', $event.detail.value)" value="{{ $user['name'] }}"></void-input>
        </void-field>
        <void-field label="Email">
            <void-input id="i-email" type="email" name="user[email]" x-void-on:void-input="$wire.set('user.email', $event.detail.value)" value="{{ $user['email'] }}"></void-input>
        </void-field>
        <void-field label="Bio">
            <void-textarea id="i-bio" name="user[bio]" x-void-on:void-input="$wire.set('user.bio', $event.detail.value)" value="{{ $user['bio'] }}"></void-textarea>
        </void-field>
        <void-field label="Country">
            <void-select id="i-country" x-void-on:void-change="$wire.set('user.country', $event.detail.value)" value="{{ $user['country'] }}">
                <select name="user[country]">
                    <option value="" disabled selected hidden>Choose…</option>
                    <option value="nz">New Zealand ({{ $ticks }})</option>
                    <option value="au">Australia</option>
                    <option value="fj">Fiji</option>
                </select>
            </void-select>
        </void-field>
        <void-checkbox id="i-remember" name="user[remember_me]" value="1" x-void-on:void-change="$wire.set('user.remember_me', $event.detail.checked)" @checked($user['remember_me'])>Remember me</void-checkbox>
        <void-radio-group id="i-plan" name="user[plan]" label="Plan" x-void-on:void-change="$wire.set('user.plan', $event.detail.value)" value="{{ $user['plan'] }}">
            <void-radio value="free">Free</void-radio>
            <void-radio value="pro">Pro</void-radio>
            <void-radio value="team">Team</void-radio>
        </void-radio-group>
        <void-field label="Volume">
            <void-slider id="i-vol" name="user[volume]" min="0" max="100" step="5" x-void-on:void-change="$wire.set('user.volume', $event.detail.value)" value="{{ $user['volume'] }}"></void-slider>
        </void-field>
        <void-switch id="i-news" name="user[newsletter]" value="yes" x-void-on:void-change="$wire.set('user.newsletter', $event.detail.checked)" @checked($user['newsletter'])>Newsletter</void-switch>
        <void-field label="Seats">
            <void-number-input id="i-seats" name="user[seats]" min="1" max="10" x-void-on:void-change="$wire.set('user.seats', $event.detail.value)" value="{{ $user['seats'] }}"></void-number-input>
        </void-field>
        <void-field label="Start date">
            <void-date-picker id="i-date" name="user[start]" x-void-on:void-change="$wire.set('user.start', $event.detail.value)" value="{{ $user['start'] }}"></void-date-picker>
        </void-field>
        <void-field label="Tags">
            <void-tags-input id="i-tags" name="user[tags]" x-void-on:void-change="$wire.set('user.tags', $event.detail.value)"></void-tags-input>
        </void-field>
        <void-field label="Framework">
            <void-combobox id="i-fw" name="user[framework]" placeholder="Pick" x-void-on:void-change="$wire.set('user.framework', $event.detail.value)" value="{{ $user['framework'] }}">
                <void-combobox-content>
                    <void-option value="react">React</void-option>
                    <void-option value="vue">Vue</void-option>
                    <void-option value="lit">Lit</void-option>
                </void-combobox-content>
            </void-combobox>
        </void-field>
        <void-field label="Skills">
            <void-multiselect id="i-skills" name="user[skills][]" placeholder="Pick many" x-void-on:void-change="$wire.set('user.skills', $event.detail.value)">
                <void-multiselect-content>
                    <void-option value="css" @selected(in_array('css', $user['skills']))>CSS</void-option>
                    <void-option value="js" @selected(in_array('js', $user['skills']))>JS</void-option>
                    <void-option value="html" @selected(in_array('html', $user['skills']))>HTML</void-option>
                </void-multiselect-content>
            </void-multiselect>
        </void-field>
        <div style="display: flex; gap: 1rem">
            <button id="save" type="submit">Save</button>
        </div>
    </form>
    <pre id="saved">{{ json_encode($saved) }}</pre>
    <pre id="current">{{ json_encode($user) }}</pre>

    <section style="display: flex; gap: 1rem; align-items: center; flex-wrap: wrap">
        <button id="open-dlg" type="button" wire:click="openDialog">Open dialog</button>
        <span id="dialog-state">Server thinks the dialog is {{ $dialogOpen ? 'open' : 'closed' }}</span>
    </section>
    <void-dialog id="dlg" @if ($dialogOpen) open @endif x-void-on:void-close="$wire.closeDialog()">
      <void-dialog-title>Server dialog</void-dialog-title>
      <void-dialog-body>
        <p id="dlg-body">Dialog body, ticks {{ $ticks }}</p>
      </void-dialog-body>
      <void-dialog-actions>
        <button id="dlg-bump" type="button" wire:click="bump">Bump from inside</button>
      </void-dialog-actions>
    </void-dialog>

    <section style="display: flex; gap: 2rem; align-items: flex-start; flex-wrap: wrap">
        <void-dropdown-menu id="dd">
          <void-dropdown-menu-trigger><button id="dd-trigger" type="button">Actions {{ $ticks }}</button></void-dropdown-menu-trigger>
          <void-dropdown-menu-content>
            <void-dropdown-menu-item>Rename</void-dropdown-menu-item>
            <void-dropdown-menu-item>Archive</void-dropdown-menu-item>
          </void-dropdown-menu-content>
        </void-dropdown-menu>
        <void-tabs id="tabs" @if ($tab !== '') value="{{ $tab }}" @endif>
          <void-tabs-list>
            <void-tabs-trigger value="one">One</void-tabs-trigger>
            <void-tabs-trigger value="two">Two</void-tabs-trigger>
          </void-tabs-list>
          <void-tabs-content value="one">Panel one, version {{ $v }}</void-tabs-content>
          <void-tabs-content value="two">Panel two, ticks {{ $ticks }}</void-tabs-content>
        </void-tabs>
        <button id="server-tab" type="button" wire:click="serverTab('two')">Server selects tab two</button>
    </section>

    <section id="gallery" style="display: flex; gap: 1rem">
        <void-image id="im1" lightbox-group="lab">
            <img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1200' height='800'%3E%3Crect width='100%25' height='100%25' fill='teal'/%3E%3C/svg%3E" alt="First picture" width="120">
            <void-image-header>
                <span id="im1-sender">Sender 1, {{ $ticks }}</span>
                <button id="im1-bump" type="button" wire:click="bump">Version {{ $v }}</button>
            </void-image-header>
            <void-image-caption><span id="im1-text">Caption 1, {{ $ticks }}</span></void-image-caption>
        </void-image>
        <void-image id="im2" lightbox-group="lab">
            <img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1200' height='800'%3E%3Crect width='100%25' height='100%25' fill='purple'/%3E%3C/svg%3E" alt="Second picture" width="120">
            <void-image-header>
                <span id="im2-sender">Sender 2, {{ $ticks }}</span>
                <button id="im2-bump" type="button" wire:click="bump">Version {{ $v }}</button>
            </void-image-header>
            <void-image-caption><span id="im2-text">Caption 2, {{ $ticks }}</span></void-image-caption>
        </void-image>
        <void-lightbox id="im3" lightbox-group="lab" label="Report">
            <void-lightbox-trigger><button type="button" id="im3-open">Report</button></void-lightbox-trigger>
            <void-lightbox-header>
                <span id="im3-sender">Sender 3, {{ $ticks }}</span>
                <button id="im3-bump" type="button" wire:click="bump">Version {{ $v }}</button>
            </void-lightbox-header>
            <void-lightbox-content><iframe id="im3-frame" title="Report" srcdoc="<p>Page 1 of the report.</p>"></iframe></void-lightbox-content>
            <void-lightbox-caption><span id="im3-text">Caption 3, {{ $ticks }}</span></void-lightbox-caption>
        </void-lightbox>
    </section>

    <section style="display: flex; gap: 1rem; align-items: center; flex-wrap: wrap">
        <void-button id="bridge-btn" variant="filled" data-name="bridge"
            x-void-on:void-click="$wire.logEvent('void-click', {id: $el.id, name: $el.dataset.name, detail: $event.detail ?? {}})">Bridge button</void-button>
        <void-select aria-label="Bridge select" id="bridge-select" x-void-on:void-change="$wire.logEvent('void-change', {id: $el.id, name: $el.querySelector('select').name, detail: $event.detail})">
            <select name="bridge_select">
                <option value="" disabled selected hidden>Bridge select</option>
                <option value="a">A</option>
                <option value="b">B</option>
            </select>
        </void-select>
        <void-checkbox id="bridge-check" name="bridge_check" value="1"
            x-void-on:void-change="$wire.logEvent('void-change', {id: $el.id, name: $el.getAttribute('name'), detail: $event.detail})">Bridge check</void-checkbox>
        <void-switch id="bridge-switch" name="bridge_switch"
            x-void-on:void-change="$wire.logEvent('void-change', {id: $el.id, name: $el.getAttribute('name'), detail: $event.detail})">Bridge switch</void-switch>
        <void-input aria-label="Bridge input" id="bridge-input" name="bridge_input" placeholder="Bridge input"
            x-void-on:void-change="$wire.logEvent('void-change', {id: $el.id, name: $el.getAttribute('name'), detail: $event.detail})"></void-input>
    </section>
    <pre id="events">{{ json_encode($events) }}</pre>
</div>
