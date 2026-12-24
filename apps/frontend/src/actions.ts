/**
 * @file apps/frontend/src/actions.ts
 * @description What the buttons of the setup page do.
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

import { api } from './api.js';
import { focusField, render } from './render.js';
import { createGroup, createRow, findProblems, getNextName, getProblemField, getShownRows, type GroupRow, type Row, showStored, toSetup, view } from './state.js';

/**
 * Load the stored switches, which drops every change
 *
 * @returns {Promise<void>} Resolves when they are shown, or the problem is.
 */
export async function loadSwitches(): Promise<void> {
  view.isBusy = true;
  render();
  const reply = await api('GET setup');
  view.isBusy = false;
  view.error = reply.ok ? '' : reply.error;
  if (reply.ok) showStored(reply.state);
  render();
}

/**
 * Save all the switches
 *
 * @returns {Promise<void>} Resolves when they are saved, or the problem is shown.
 */
export async function saveSwitches(): Promise<void> {
  if (view.setup === undefined || view.isBusy || findProblems().size > 0) return;
  view.isBusy = true;
  render();
  const reply = await api('POST setup', { revision: view.setup.revision, ...toSetup() });
  view.isBusy = false;
  view.error = reply.ok ? '' : reply.error;
  if (reply.ok) showStored(reply.state);
  render();
  // The button that was clicked is gone or drawn anew: go to what came of it.
  document.getElementById('outcome')?.focus({ preventScroll: true });
}

/**
 * Drop every change that is not saved, and load the switches again: they may have changed somewhere else
 *
 * @returns {Promise<void>} Resolves when they are shown, or the problem is.
 */
export async function discardChanges(): Promise<void> {
  if (view.setup !== undefined) showStored(view.setup);
  await loadSwitches();
}

/**
 * Add a switch at the end of the list, and go to its name
 *
 * @returns {void}
 */
export function addSwitch(): void {
  const row = createRow();
  view.rows.push(row);
  view.filter = '';
  render();
  focusField(row.key);
}

/**
 * Add a switch like another one below it, and go to its name
 *
 * @param {Row} row The other one.
 * @returns {void}
 */
export function duplicateSwitch(row: Row): void {
  const copy = createRow({ name: getNextName(row.name), type: row.type, autoOff: row.autoOff, seconds: row.seconds, sensor: row.sensor, group: row.group });
  view.rows.splice(view.rows.indexOf(row) + 1, 0, copy);
  // The copy has another name, which the search may not find.
  view.filter = '';
  render();
  focusField(copy.key);
}

/**
 * Take a switch out of the list, and go to the next one
 *
 * @param {Row} row The switch.
 * @returns {void}
 */
export function deleteSwitch(row: Row): void {
  const shown = getShownRows();
  const index = shown.indexOf(row);
  const next = shown[index + 1] ?? shown[index - 1];
  view.rows = view.rows.filter((other) => other !== row);
  render();
  document.getElementById(next === undefined ? 'filter' : `delete-${next.key}`)?.focus();
}

/**
 * Add a group at the end of the groups, and go to its name
 *
 * @returns {void}
 */
export function addGroup(): void {
  const group = createGroup();
  view.groups.push(group);
  render();
  focusField(group.key);
}

/**
 * Take a group away, which leaves its switches in none
 *
 * @param {GroupRow} group The group.
 * @returns {void}
 */
export function deleteGroup(group: GroupRow): void {
  view.groups = view.groups.filter((other) => other !== group);
  for (const row of view.rows) if (row.group === group.key) row.group = undefined;
  render();
  document.getElementById('add-group')?.focus();
}

/**
 * Open or close the field that takes a list of names
 *
 * @param {boolean} isOpen Whether to open it.
 * @returns {void}
 */
export function toggleSeveral(isOpen: boolean): void {
  view.isAddingSeveral = isOpen;
  view.several = '';
  render();
  if (isOpen) document.getElementById('several')?.focus();
}

/**
 * Add a switch for each line of the field that takes a list of names
 *
 * @returns {void}
 */
export function addSeveral(): void {
  const names = view.several
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  const rows = names.map((name) => createRow({ name }));
  view.rows.push(...rows);
  view.filter = '';
  toggleSeveral(false);
  if (rows.length > 0) focusField(rows[0].key);
}

/**
 * Go to the first switch that is not valid
 *
 * @returns {void}
 */
export function showFirstProblem(): void {
  const [first] = findProblems();
  if (first === undefined) return;
  const [key, problem] = first;
  view.filter = '';
  render();
  focusField(key, getProblemField(problem));
}
