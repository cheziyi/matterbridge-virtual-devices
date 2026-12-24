/**
 * @file apps/frontend/src/page.ts
 * @description What the setup page draws: the list of the switches, one on each line, and the bar that saves them.
 * @author Calvin Che
 * @created 2026-12-23
 * @version 1.0.0
 * @license Apache-2.0
 *
 * Copyright 2026 Calvin Che.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import type { SensorType } from '../../../src/switchRules.js';
import {
  addDimmer,
  addGroup,
  addSeveral,
  addSwitch,
  deleteDimmer,
  deleteGroup,
  deleteSwitch,
  discardChanges,
  duplicateSwitch,
  loadSetup,
  saveSetup,
  showFirstProblem,
  toggleSeveral,
} from './actions.js';
import { type Child, h } from './dom.js';
import { type AnyRow, countChanges, type DimmerRow, findProblems, getAllRows, getProblemField, getShownRows, type GroupRow, hasChanges, type Row, view } from './state.js';

const sensorNames: Record<SensorType, string> = {
  none: 'No sensor',
  motion: 'Motion sensor',
  contact: 'Contact sensor',
  leak: 'Leak sensor',
  freeze: 'Freeze sensor',
  rain: 'Rain sensor',
  smoke: 'Smoke alarm',
  carbonMonoxide: 'CO alarm',
};

function button(label: string, onclick: () => void, kind: 'primary' | 'quiet' = 'quiet', props: Record<string, unknown> = {}): HTMLButtonElement {
  return h('button', { type: 'button', class: `button ${kind}`, onclick, disabled: view.isBusy, ...props }, label);
}

function changesText(): string {
  const { added, changed, deleted, takesDevicesAway } = countChanges();
  const counts = [added > 0 ? `${added} added` : '', changed > 0 ? `${changed} changed` : '', deleted > 0 ? `${deleted} deleted` : ''];
  const text = `Not saved: ${counts.filter((count) => count !== '').join(', ')}.`;
  return takesDevicesAway ? `${text} This takes devices out of your Matter apps, and out of the automations that use them.` : text;
}

/**
 * Show what is wrong and what is not saved, without a redraw of the fields
 *
 * @returns {void}
 */
function refresh(): void {
  const problems = findProblems();
  for (const row of getAllRows()) {
    const problem = problems.get(row.key) ?? '';
    const text = document.getElementById(`problem-${row.key}`);
    if (text !== null && text.textContent !== problem) text.textContent = problem;
    const wrongField = problem === '' ? undefined : getProblemField(problem);
    for (const field of ['name', 'seconds', 'sensor', 'pause']) document.getElementById(`${field}-${row.key}`)?.setAttribute('aria-invalid', String(field === wrongField));
  }
  for (const { key, name } of view.groups) {
    for (const option of document.querySelectorAll(`.group option[value="${key}"]`)) option.textContent = groupLabel(name);
  }
  document.getElementById('save-bar')?.replaceWith(saveBar());
}

function groupLabel(name: string): string {
  return name.trim() === '' ? 'New group' : name.trim();
}

function nameField(row: AnyRow): HTMLElement {
  if (row.isNameFixed) return h('span', { class: 'name fixed' }, row.name);
  return h('input', {
    'type': 'text',
    'id': `name-${row.key}`,
    'class': 'name',
    'value': row.name,
    'placeholder': 'pauseSwitch' in row ? 'Name of the group' : 'Name in your Matter apps',
    'autocomplete': 'off',
    'disabled': view.isBusy,
    'aria-label': 'Name',
    'aria-describedby': `problem-${row.key}`,
    'oninput': (event: Event) => {
      row.name = (event.target as HTMLInputElement).value;
      refresh();
    },
  });
}

function groupSelect(row: Row | DimmerRow, label: string): HTMLElement {
  return h(
    'select',
    {
      'class': 'group',
      'aria-label': `Group of ${label}`,
      'disabled': view.isBusy,
      'onchange': (event: Event) => {
        const { value } = event.target as HTMLSelectElement;
        row.group = value === '' ? undefined : Number(value);
        refresh();
      },
    },
    h('option', { value: '', selected: row.group === undefined }, 'No group'),
    ...view.groups.map(({ key, name }) => h('option', { value: String(key), selected: row.group === key }, groupLabel(name))),
  );
}

function groupRow(group: GroupRow): HTMLElement {
  const label = group.name === '' ? 'new group' : group.name;
  return h(
    'li',
    {},
    h('div', { class: 'name-cell' }, nameField(group), h('p', { id: `problem-${group.key}`, class: 'row-problem problem-text' })),
    h(
      'label',
      { class: 'check' },
      h('input', {
        'type': 'checkbox',
        'id': `pause-${group.key}`,
        'checked': group.pauseSwitch,
        'disabled': view.isBusy,
        'aria-label': `Pause switch of ${label}`,
        'aria-describedby': `problem-${group.key}`,
        'onchange': (event: Event) => {
          group.pauseSwitch = (event.target as HTMLInputElement).checked;
          refresh();
        },
      }),
      'Pause switch',
    ),
    button('Delete', () => deleteGroup(group), 'quiet', { 'aria-label': `Delete the group ${label}` }),
  );
}

function groupList(): HTMLElement {
  return h(
    'section',
    { class: 'compact' },
    h('div', { class: 'heading' }, h('h2', {}, 'Groups'), button('Add a group', addGroup, 'quiet', { id: 'add-group' })),
    h(
      'p',
      { class: 'help' },
      'A group can have a pause switch, which is one more switch in your Matter apps. While it is on, nothing changes the switches and the dimmers of the group.',
    ),
    view.groups.length > 0 ? h('ul', {}, ...view.groups.map(groupRow)) : null,
  );
}

function dimmerRow(dimmer: DimmerRow): HTMLElement {
  const label = dimmer.name === '' ? 'new dimmer' : dimmer.name;
  return h(
    'li',
    {},
    h('div', { class: 'name-cell' }, nameField(dimmer), h('p', { id: `problem-${dimmer.key}`, class: 'row-problem problem-text' })),
    view.groups.length > 0 ? groupSelect(dimmer, label) : null,
    button('Delete', () => deleteDimmer(dimmer), 'quiet', { 'aria-label': `Delete ${label}` }),
  );
}

function dimmerList(): HTMLElement {
  return h(
    'section',
    { class: 'compact' },
    h('div', { class: 'heading' }, h('h2', {}, 'Dimmers'), button('Add a dimmer', addDimmer, 'quiet', { id: 'add-dimmer' })),
    h('p', { class: 'help' }, 'A dimmer is a light in your Matter apps that keeps the brightness you set, for automations that need more than on or off.'),
    view.dimmers.length > 0 ? h('ul', {}, ...view.dimmers.map(dimmerRow)) : null,
  );
}

function switchRow(row: Row): HTMLElement {
  const label = row.name === '' ? 'new switch' : row.name;
  const seconds = h('input', {
    'type': 'text',
    'inputmode': 'decimal',
    'id': `seconds-${row.key}`,
    'class': 'seconds',
    'value': row.seconds,
    'disabled': view.isBusy,
    'aria-label': `Seconds until ${label} turns itself off`,
    'aria-describedby': `problem-${row.key}`,
    'oninput': (event: Event) => {
      row.seconds = (event.target as HTMLInputElement).value;
      refresh();
    },
  });
  const time = h('span', { class: 'off', hidden: !row.autoOff }, seconds, 's');
  return h(
    'tr',
    {},
    h('td', { class: 'name-cell' }, nameField(row), h('p', { id: `problem-${row.key}`, class: 'row-problem problem-text' })),
    h(
      'td',
      {},
      h(
        'span',
        { class: 'off' },
        h(
          'select',
          {
            'aria-label': `When ${label} turns itself off`,
            'disabled': view.isBusy,
            'onchange': (event: Event) => {
              row.autoOff = (event.target as HTMLSelectElement).value === 'auto';
              time.hidden = !row.autoOff;
              refresh();
            },
          },
          h('option', { value: 'auto', selected: row.autoOff }, 'After'),
          h('option', { value: 'never', selected: !row.autoOff }, 'Never'),
        ),
        time,
      ),
    ),
    h(
      'td',
      {},
      h(
        'select',
        {
          'id': `sensor-${row.key}`,
          'aria-label': `Sensor of ${label}`,
          'aria-describedby': `problem-${row.key}`,
          'disabled': view.isBusy,
          'onchange': (event: Event) => {
            row.sensor = (event.target as HTMLSelectElement).value as SensorType;
            refresh();
          },
        },
        ...Object.entries(sensorNames).map(([value, name]) => h('option', { value, selected: row.sensor === value }, name)),
      ),
    ),
    view.groups.length > 0 ? h('td', {}, groupSelect(row, label)) : null,
    h(
      'td',
      {},
      h(
        'span',
        { class: 'row-actions' },
        button('Duplicate', () => duplicateSwitch(row), 'quiet', { 'aria-label': `Duplicate ${label}` }),
        button('Delete', () => deleteSwitch(row), 'quiet', { 'id': `delete-${row.key}`, 'aria-label': `Delete ${label}` }),
      ),
    ),
  );
}

function switchList(): HTMLElement {
  const rows = getShownRows();
  if (view.rows.length === 0) return h('p', { id: 'list', class: 'empty' }, 'No switches yet. Add one, or paste a list of names with Add several.');
  if (rows.length === 0) return h('p', { id: 'list', class: 'empty' }, `No switch has "${view.filter.trim()}" in its name.`);
  return h(
    'table',
    { id: 'list' },
    h(
      'thead',
      {},
      h(
        'tr',
        {},
        ...['Name', 'Turns itself off', 'Linked sensor', ...(view.groups.length > 0 ? ['Group'] : [])].map((name) => h('th', { scope: 'col' }, name)),
        h('th', { scope: 'col' }, h('span', { class: 'visually-hidden' }, 'Actions')),
      ),
    ),
    h('tbody', {}, ...rows.map(switchRow)),
  );
}

function severalForm(): HTMLElement {
  return h(
    'div',
    { class: 'several' },
    h('label', { for: 'several' }, 'Names, one on each line'),
    h('textarea', {
      id: 'several',
      value: view.several,
      disabled: view.isBusy,
      placeholder: 'Goodnight\nMovie Time\nGuest Mode',
      oninput: (event: Event) => {
        view.several = (event.target as HTMLTextAreaElement).value;
      },
    }),
    h('p', { class: 'help' }, 'Each is a switch that turns off after 1 second and has no sensor, until you change it in the list.'),
    h(
      'div',
      { class: 'actions' },
      button('Add to the list', addSeveral, 'primary'),
      button('Cancel', () => toggleSeveral(false)),
    ),
  );
}

function saveBar(): HTMLElement {
  const problems = findProblems().size;
  const problemText = problems === 1 ? '1 correction needed.' : `${problems} corrections needed.`;
  const isShown = hasChanges() || problems > 0;
  return h(
    'div',
    { id: 'save-bar', class: 'save-bar', hidden: !isShown },
    h(
      'p',
      { class: 'summary', role: 'status' },
      hasChanges() ? changesText() : null,
      problems > 0 ? h('span', { class: 'problem-text' }, `${hasChanges() ? ' ' : ''}${problemText}`) : null,
    ),
    h(
      'div',
      { class: 'actions' },
      problems > 0 ? button('Show', showFirstProblem) : null,
      hasChanges() ? button('Discard', () => void discardChanges()) : null,
      button(view.isBusy ? 'Saving…' : 'Save', () => void saveSetup(), 'primary', { disabled: view.isBusy || problems > 0 || !hasChanges() }),
    ),
  );
}

/**
 * Draw the page
 *
 * @returns {Child[]} The contents of the page.
 */
export function drawPage(): Child[] {
  const error = view.error === '' ? null : h('p', { id: 'outcome', class: 'notice problem', role: 'alert', tabindex: '-1' }, view.error);
  if (view.setup === undefined) {
    const loading = h('p', { class: 'notice', role: 'status' }, h('span', { class: 'spinner' }), 'Loading…');
    return [h('h1', {}, 'Virtual devices'), view.isBusy ? loading : error, view.isBusy ? null : button('Try again', () => void loadSetup(), 'primary')];
  }
  const restart = view.setup.needsRestart
    ? h('p', { id: 'outcome', class: 'notice', role: 'status', tabindex: '-1' }, 'Saved. Restart Matterbridge to bring the changes to your Matter apps.')
    : null;
  // What is wrong is filled in once the rows are on the page.
  queueMicrotask(refresh);
  return [
    h('h1', {}, 'Virtual devices'),
    groupList(),
    dimmerList(),
    h(
      'section',
      {},
      h(
        'div',
        { class: 'heading' },
        h('h2', {}, 'Switches'),
        h(
          'div',
          { class: 'actions' },
          button('Add several', () => toggleSeveral(true)),
          button('Add a switch', addSwitch, 'primary'),
        ),
      ),
      h(
        'p',
        { class: 'help' },
        'A linked sensor is one more device in your Matter apps. While the switch is on, it detects something, which can start an automation. Your apps take a smoke or CO alarm for a real one.',
      ),
    ),
    view.isAddingSeveral ? severalForm() : null,
    view.rows.length > 0
      ? h(
          'div',
          { class: 'toolbar actions' },
          h('input', {
            'type': 'search',
            'id': 'filter',
            'value': view.filter,
            'placeholder': 'Search by name',
            'aria-label': 'Search by name',
            'oninput': (event: Event) => {
              view.filter = (event.target as HTMLInputElement).value;
              document.getElementById('list')?.replaceWith(switchList());
              refresh();
            },
          }),
          h('span', { class: 'meta' }, view.rows.length === 1 ? '1 switch' : `${view.rows.length} switches`),
        )
      : null,
    switchList(),
    // A new switch goes to the end of the list, which is far from the button above a long one.
    view.rows.length > 0 ? button('Add a switch', addSwitch, 'quiet', { class: 'button quiet below' }) : null,
    h('footer', {}, error ?? restart, saveBar()),
  ];
}
