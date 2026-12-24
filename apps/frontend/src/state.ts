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
import {
  defaultAutoOffInSeconds,
  findProblems as findSetupProblems,
  type GroupSettings,
  type SensorType,
  type Setup,
  type SwitchSettings,
  type SwitchType,
} from '../../../src/switchRules.js';

/** One group as it is on the page. */
export interface GroupRow extends GroupSettings {
  /** Tells the groups and the switches apart on the page, whatever their names. */
  key: number;
  /** Whether the group is stored under its name, which tells its pause switch apart in Matter. */
  isNameFixed: boolean;
}

/** One switch as it is on the page. */
export interface Row {
  /** Tells the groups and the switches apart on the page, whatever their names. */
  key: number;
  name: string;
  /** Whether the switch is stored under its name, which tells it apart in Matter: another name would be another device. */
  isNameFixed: boolean;
  type: SwitchType;
  autoOff: boolean;
  /** The time as it was typed. */
  seconds: string;
  sensor: SensorType;
  /** The key of its group. */
  group?: number;
}

/** A field of a group or a switch: with the key of its row, the id of the element. */
export type Field = 'name' | 'seconds' | 'sensor' | 'pause';

/** What is different from the stored groups and switches. */
export interface Changes {
  added: number;
  changed: number;
  deleted: number;
  /** Whether a device leaves Matter: a deleted switch, one that becomes a dimmer or back, and a sensor or a pause switch that is not wanted any more. */
  takesDevicesAway: boolean;
}

export const view = {
  setup: undefined as SetupState | undefined,
  groups: [] as GroupRow[],
  rows: [] as Row[],
  /** The groups and the switches as they were loaded, by their keys. */
  loaded: new Map<number, string>(),
  /** The devices of those, to tell which ones leave Matter. */
  loadedDevices: [] as string[],
  filter: '',
  isAddingSeveral: false,
  /** The names typed or pasted so far, one on each line. */
  several: '',
  isBusy: false,
  error: '',
};

let lastKey = 0;

function getDevices(row: Row | GroupRow): string[] {
  if ('pauseSwitch' in row) return row.pauseSwitch ? [`pause ${row.key}`] : [];
  return row.sensor === 'none' ? [`${row.type} ${row.key}`] : [`${row.type} ${row.key}`, `${row.sensor} ${row.key}`];
}

function describe(row: Row | GroupRow): string {
  if ('pauseSwitch' in row) return JSON.stringify([row.name.trim(), row.pauseSwitch]);
  return JSON.stringify([row.name.trim(), row.type, row.autoOff, row.autoOff ? parseSeconds(row.seconds) : 0, row.sensor, row.group]);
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
 * @param {Partial<Row>} [settings] What it has besides being an ordinary switch, with a time of 1 second and no sensor.
 * @returns {Row} The row.
 */
export function createRow(settings: Partial<Omit<Row, 'key'>> = {}): Row {
  lastKey += 1;
  return { name: '', isNameFixed: false, type: 'switch', autoOff: true, seconds: String(defaultAutoOffInSeconds), sensor: 'none', ...settings, key: lastKey };
}

/**
 * Create a row for a new group
 *
 * @param {Partial<GroupRow>} [settings] What it has besides a pause switch.
 * @returns {GroupRow} The row.
 */
export function createGroup(settings: Partial<Omit<GroupRow, 'key'>> = {}): GroupRow {
  lastKey += 1;
  return { name: '', isNameFixed: false, pauseSwitch: true, ...settings, key: lastKey };
}

/** Puts names in the order a reader expects: "Lamp 2" before "Lamp 10", capitals or not. */
const collator = new Intl.Collator(undefined, { numeric: true });

function compareNames(first: Row | GroupRow, second: Row | GroupRow): number {
  return collator.compare(first.name, second.name);
}

/**
 * Show the groups and the switches as the plugin has them, and forget every change
 *
 * A stored name that is not valid, or that a switch before it has, belongs to nothing yet and can still be corrected.
 *
 * @param {SetupState} setup What the plugin sent.
 * @returns {void}
 */
export function showStored(setup: SetupState): void {
  view.setup = setup;
  // Without a time, a sensor and a pause switch, only the name can be wrong.
  const nameProblems = findSetupProblems({
    groups: setup.groups.map((group) => ({ ...group, pauseSwitch: false })),
    switches: setup.switches.map((settings) => ({ ...settings, autoOff: false, sensor: 'none' })),
  });
  view.groups = setup.groups.map((group, index) => createGroup({ ...group, isNameFixed: nameProblems.groups[index] === undefined }));
  view.rows = setup.switches.map(({ autoOffAfterInSeconds, group, ...settings }, index) =>
    createRow({
      ...settings,
      isNameFixed: nameProblems.switches[index] === undefined,
      seconds: String(autoOffAfterInSeconds),
      group: view.groups.find(({ name }) => name === group)?.key,
    }),
  );
  // After the names are checked: of two switches with one name, the plugin takes the first one that is stored.
  view.groups.sort(compareNames);
  view.rows.sort(compareNames);
  view.loaded = new Map([...view.groups, ...view.rows].map((row) => [row.key, describe(row)]));
  view.loadedDevices = [...view.groups, ...view.rows].flatMap(getDevices);
}

/**
 * Read a row as the plugin takes it
 *
 * @param {Row} row The row.
 * @returns {SwitchSettings} The switch. A time that is not used is the default one when it is not valid.
 */
export function toSwitch(row: Row): SwitchSettings {
  const seconds = parseSeconds(row.seconds);
  const group = view.groups.find(({ key }) => key === row.group);
  return {
    name: row.name.trim(),
    type: row.type,
    autoOff: row.autoOff,
    autoOffAfterInSeconds: !row.autoOff && Number.isNaN(seconds) ? defaultAutoOffInSeconds : seconds,
    sensor: row.sensor,
    ...(group === undefined ? {} : { group: group.name.trim() }),
  };
}

/**
 * Read the groups and the switches as the plugin takes them
 *
 * @returns {Setup} The groups and the switches, in their order.
 */
export function toSetup(): Setup {
  return { groups: view.groups.map(({ name, pauseSwitch }) => ({ name: name.trim(), pauseSwitch })), switches: view.rows.map(toSwitch) };
}

function fixedFirst<R extends Row | GroupRow>(rows: readonly R[]): R[] {
  return [...rows.filter((row) => row.isNameFixed), ...rows.filter((row) => !row.isNameFixed)];
}

/**
 * Tell what is wrong with the groups and the switches, by the plugin's own rules
 *
 * Of two with one name, the later one is wrong. Those whose name is fixed go first, so that it is one that can be
 * corrected.
 *
 * @returns {Map<number, string>} What is wrong with each that is not valid, by its key.
 */
export function findProblems(): Map<number, string> {
  const groups = fixedFirst(view.groups);
  const rows = fixedFirst(view.rows);
  const problems = findSetupProblems({ groups, switches: rows.map(toSwitch) });
  const found = [...groups.map(({ key }, index) => [key, problems.groups[index]] as const), ...rows.map(({ key }, index) => [key, problems.switches[index]] as const)];
  return new Map(found.flatMap(([key, problem]) => (problem === undefined ? [] : [[key, problem]])));
}

/**
 * Tell which field of a row corrects a problem
 *
 * @param {string} problem What is wrong with the row.
 * @returns {Field} The field.
 */
export function getProblemField(problem: string): Field {
  if (problem.startsWith('Enter a time')) return 'seconds';
  if (problem.startsWith('Its pause switch')) return 'pause';
  return problem.startsWith('Its sensor') ? 'sensor' : 'name';
}

/**
 * Count what is different from the stored groups and switches
 *
 * @returns {Changes} The counts.
 */
export function countChanges(): Changes {
  const rows = [...view.groups, ...view.rows];
  const devices = new Set(rows.flatMap(getDevices));
  const stored = rows.filter((row) => view.loaded.has(row.key));
  return {
    added: rows.length - stored.length,
    changed: stored.filter((row) => view.loaded.get(row.key) !== describe(row)).length,
    deleted: view.loaded.size - stored.length,
    takesDevicesAway: view.loadedDevices.some((device) => !devices.has(device)),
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
