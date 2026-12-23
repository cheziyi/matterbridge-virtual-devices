/**
 * @file apps/frontend/src/state.ts
 * @description What the setup page knows at any moment: the switches as they are stored, and as the user is changing them.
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

import type { SetupState } from '../../../src/setup/setupApi.js';
import { defaultAutoOffInSeconds, findSwitchProblems, type SensorType, type SwitchSettings } from '../../../src/switchRules.js';

/** One switch as it is on the page. */
export interface Row {
  /** Tells the rows apart on the page, whatever their names. */
  key: number;
  name: string;
  /** Whether the switch is stored under its name, which tells it apart in Matter: another name would be another device. */
  isNameFixed: boolean;
  autoOff: boolean;
  /** The time as it was typed. */
  seconds: string;
  sensor: SensorType;
}

/** What is different from the stored switches. */
export interface Changes {
  added: number;
  changed: number;
  deleted: number;
}

export const view = {
  setup: undefined as SetupState | undefined,
  rows: [] as Row[],
  /** The rows as they were loaded, by their keys. */
  loaded: new Map<number, string>(),
  filter: '',
  isAddingSeveral: false,
  /** The names typed or pasted so far, one on each line. */
  several: '',
  isBusy: false,
  error: '',
};

let lastKey = 0;

function describe(row: Row): string {
  return JSON.stringify([row.name.trim(), row.autoOff, row.autoOff ? parseSeconds(row.seconds) : 0, row.sensor]);
}

/**
 * Read the time of a row
 *
 * @param {string} text The time as it was typed, with a point or a comma.
 * @returns {number} The time in seconds, or NaN when it is no number.
 */
function parseSeconds(text: string): number {
  return text.trim() === '' ? Number.NaN : Number(text.trim().replace(',', '.'));
}

/**
 * Create a row for a new switch
 *
 * @param {Partial<Row>} [settings] What it has besides a time of 1 second and no sensor.
 * @returns {Row} The row.
 */
export function createRow(settings: Partial<Omit<Row, 'key'>> = {}): Row {
  lastKey += 1;
  return { name: '', isNameFixed: false, autoOff: true, seconds: String(defaultAutoOffInSeconds), sensor: 'none', ...settings, key: lastKey };
}

/**
 * Show the switches as the plugin has them, and forget every change
 *
 * A stored name that is not valid, or that a switch before it has, belongs to no device yet and can still be corrected.
 *
 * @param {SetupState} setup What the plugin sent.
 * @returns {void}
 */
export function showStored(setup: SetupState): void {
  view.setup = setup;
  // Without a time and a sensor, only the name can be wrong.
  const nameProblems = findSwitchProblems(setup.switches.map((settings) => ({ ...settings, autoOff: false, sensor: 'none' })));
  view.rows = setup.switches.map(({ autoOffAfterInSeconds, ...settings }, index) =>
    createRow({ ...settings, isNameFixed: nameProblems[index] === undefined, seconds: String(autoOffAfterInSeconds) }),
  );
  view.loaded = new Map(view.rows.map((row) => [row.key, describe(row)]));
}

/**
 * Read a row as the plugin takes it
 *
 * @param {Row} row The row.
 * @returns {SwitchSettings} The switch. A time that is not used is the default one when it is not valid.
 */
export function toSwitch(row: Row): SwitchSettings {
  const seconds = parseSeconds(row.seconds);
  return {
    name: row.name.trim(),
    autoOff: row.autoOff,
    autoOffAfterInSeconds: !row.autoOff && Number.isNaN(seconds) ? defaultAutoOffInSeconds : seconds,
    sensor: row.sensor,
  };
}

/**
 * Tell what is wrong with the rows, by the plugin's own rules
 *
 * Of two switches with one name, the later one is wrong. Those whose name is fixed go first, so that it is one that can
 * be corrected.
 *
 * @returns {Map<number, string>} What is wrong with each row that is not valid, by its key.
 */
export function findProblems(): Map<number, string> {
  const rows = [...view.rows.filter((row) => row.isNameFixed), ...view.rows.filter((row) => !row.isNameFixed)];
  const problems = findSwitchProblems(rows.map(toSwitch));
  return new Map(rows.flatMap((row, index) => (problems[index] === undefined ? [] : [[row.key, problems[index]]])));
}

/**
 * Tell which field of a row corrects a problem
 *
 * @param {string} problem What is wrong with the row.
 * @returns {'name' | 'seconds' | 'sensor'} The field.
 */
export function getProblemField(problem: string): 'name' | 'seconds' | 'sensor' {
  if (problem.startsWith('Enter a time')) return 'seconds';
  return problem.startsWith('Its sensor') ? 'sensor' : 'name';
}

/**
 * Count what is different from the stored switches
 *
 * @returns {Changes} The counts.
 */
export function countChanges(): Changes {
  const stored = view.rows.filter((row) => view.loaded.has(row.key));
  return {
    added: view.rows.length - stored.length,
    changed: stored.filter((row) => view.loaded.get(row.key) !== describe(row)).length,
    deleted: view.loaded.size - stored.length,
  };
}

/**
 * Tell whether anything is not saved
 *
 * @returns {boolean} True when it is.
 */
export function hasChanges(): boolean {
  const { added, changed, deleted } = countChanges();
  return added + changed + deleted > 0;
}

/**
 * Get the rows whose name has the text that is searched for
 *
 * @returns {Row[]} The rows, in their order: all of them when nothing is searched for.
 */
export function getShownRows(): Row[] {
  const text = view.filter.trim().toLowerCase();
  return view.rows.filter((row) => row.name.toLowerCase().includes(text));
}

/**
 * Get a name no switch has, from that of another: `Lamp` gives `Lamp 2`, and `Lamp 2` gives `Lamp 3`
 *
 * @param {string} name The name of the other switch.
 * @returns {string} The name.
 */
export function getNextName(name: string): string {
  const names = new Set(view.rows.map((row) => row.name.trim()));
  const base = name.trim().replace(/ \d+$/, '');
  let count = 2;
  while (names.has(`${base} ${count}`)) count += 1;
  return `${base} ${count}`;
}
