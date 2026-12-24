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
  type DimmerSettings,
  findProblems as findSetupProblems,
  type GroupSettings,
  type SensorType,
  type Setup,
  type SwitchSettings,
} from '../../../src/switchRules.js';

/** One group as it is on the page. */
export interface GroupRow extends GroupSettings {
  /** Tells the groups, the switches and the dimmers apart on the page, whatever their names. */
  key: number;
  /** Whether the group is stored under its name, which tells its pause switch apart in Matter. */
  isNameFixed: boolean;
}

/** One switch as it is on the page. */
export interface Row {
  /** Tells the groups, the switches and the dimmers apart on the page, whatever their names. */
  key: number;
  name: string;
  /** Whether the switch is stored under its name, which tells it apart in Matter: another name would be another device. */
  isNameFixed: boolean;
  autoOff: boolean;
  /** The time as it was typed. */
  seconds: string;
  sensor: SensorType;
  /** The key of its group. */
  group?: number;
}

/** One dimmer as it is on the page. */
export interface DimmerRow {
  /** Tells the groups, the switches and the dimmers apart on the page, whatever their names. */
  key: number;
  name: string;
  /** Whether the dimmer is stored under its name, as for a switch. */
  isNameFixed: boolean;
  /** The key of its group. */
  group?: number;
}

/** A group, a switch or a dimmer as it is on the page. */
export type AnyRow = GroupRow | Row | DimmerRow;

/** A field of a group, a switch or a dimmer: with the key of its row, the id of the element. */
export type Field = 'name' | 'seconds' | 'sensor' | 'pause';

/** What is different from the stored groups, switches and dimmers. */
export interface Changes {
  added: number;
  changed: number;
  deleted: number;
  /** Whether a device leaves Matter: a deleted switch or dimmer, and a sensor or a pause switch that is not wanted any more. */
  takesDevicesAway: boolean;
}

export const view = {
  setup: undefined as SetupState | undefined,
  groups: [] as GroupRow[],
  /** The switches. */
  rows: [] as Row[],
  dimmers: [] as DimmerRow[],
  /** The groups, the switches and the dimmers as they were loaded, by their keys. */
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

/**
 * Get everything that can be changed on the page
 *
 * @returns {AnyRow[]} The groups, the switches and the dimmers.
 */
export function getAllRows(): AnyRow[] {
  return [...view.groups, ...view.rows, ...view.dimmers];
}

function getDevices(row: AnyRow): string[] {
  if ('pauseSwitch' in row) return row.pauseSwitch ? [`pause ${row.key}`] : [];
  const device = `device ${row.key}`;
  return 'sensor' in row && row.sensor !== 'none' ? [device, `${row.sensor} ${row.key}`] : [device];
}

function describe(row: AnyRow): string {
  if ('pauseSwitch' in row) return JSON.stringify([row.name.trim(), row.pauseSwitch]);
  if (!('autoOff' in row)) return JSON.stringify([row.name.trim(), row.group]);
  return JSON.stringify([row.name.trim(), row.autoOff, row.autoOff ? parseSeconds(row.seconds) : 0, row.sensor, row.group]);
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
 * @param {Partial<Row>} [settings] What it has besides being a momentary switch, with a time of 1 second and no sensor.
 * @returns {Row} The row.
 */
export function createRow(settings: Partial<Omit<Row, 'key'>> = {}): Row {
  lastKey += 1;
  return { name: '', isNameFixed: false, autoOff: true, seconds: String(defaultAutoOffInSeconds), sensor: 'none', ...settings, key: lastKey };
}

/**
 * Create a row for a new dimmer
 *
 * @param {Partial<DimmerRow>} [settings] What it has besides being in no group.
 * @returns {DimmerRow} The row.
 */
export function createDimmer(settings: Partial<Omit<DimmerRow, 'key'>> = {}): DimmerRow {
  lastKey += 1;
  return { name: '', isNameFixed: false, ...settings, key: lastKey };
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

function compareNames(first: AnyRow, second: AnyRow): number {
  return collator.compare(first.name, second.name);
}

/**
 * Show the groups, the switches and the dimmers as the plugin has them, and forget every change
 *
 * A stored name that is not valid, or that a device before it has, belongs to nothing yet and can still be corrected.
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
    dimmers: setup.dimmers,
  });
  const findGroup = (name?: string): number | undefined => view.groups.find((group) => group.name === name)?.key;
  view.groups = setup.groups.map((group, index) => createGroup({ ...group, isNameFixed: nameProblems.groups[index] === undefined }));
  view.rows = setup.switches.map(({ autoOffAfterInSeconds, group, ...settings }, index) =>
    createRow({
      ...settings,
      isNameFixed: nameProblems.switches[index] === undefined,
      seconds: String(autoOffAfterInSeconds),
      group: findGroup(group),
    }),
  );
  view.dimmers = setup.dimmers.map(({ name, group }, index) => createDimmer({ name, isNameFixed: nameProblems.dimmers[index] === undefined, group: findGroup(group) }));
  // After the names are checked: of two devices with one name, the plugin takes the first one that is stored.
  view.groups.sort(compareNames);
  view.rows.sort(compareNames);
  view.dimmers.sort(compareNames);
  view.loaded = new Map(getAllRows().map((row) => [row.key, describe(row)]));
  view.loadedDevices = getAllRows().flatMap(getDevices);
}

/**
 * Tell whether a reply comes from a plugin as old as before the dimmers
 *
 * Matterbridge serves the page of an update at once, while the plugin of before runs until the restart. It would drop
 * the dimmers it is sent.
 *
 * @param {Partial<SetupState>} setup What the plugin sent.
 * @returns {boolean} True when Matterbridge has to be restarted first.
 */
export function isFromOldPlugin(setup: Partial<SetupState>): boolean {
  return setup.dimmers === undefined;
}

function toGroup(key?: number): { group?: string } {
  const group = view.groups.find((other) => other.key === key);
  return group === undefined ? {} : { group: group.name.trim() };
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
    ...toGroup(row.group),
  };
}

function toDimmer(row: DimmerRow): DimmerSettings {
  return { name: row.name.trim(), ...toGroup(row.group) };
}

/**
 * Read the groups, the switches and the dimmers as the plugin takes them
 *
 * @returns {Setup} The groups, the switches and the dimmers, in their order.
 */
export function toSetup(): Setup {
  return {
    groups: view.groups.map(({ name, pauseSwitch }) => ({ name: name.trim(), pauseSwitch })),
    switches: view.rows.map(toSwitch),
    dimmers: view.dimmers.map(toDimmer),
  };
}

function fixedFirst<R extends AnyRow>(rows: readonly R[]): R[] {
  return [...rows.filter((row) => row.isNameFixed), ...rows.filter((row) => !row.isNameFixed)];
}

/**
 * Tell what is wrong with the groups, the switches and the dimmers, by the plugin's own rules
 *
 * Of two with one name, the later one is wrong. Those whose name is fixed go first, so that it is one that can be
 * corrected.
 *
 * @returns {Map<number, string>} What is wrong with each that is not valid, by its key.
 */
export function findProblems(): Map<number, string> {
  const groups = fixedFirst(view.groups);
  const rows = fixedFirst(view.rows);
  const dimmers = fixedFirst(view.dimmers);
  const problems = findSetupProblems({ groups, switches: rows.map(toSwitch), dimmers: dimmers.map(toDimmer) });
  // The rules go through the switches first. The name of a stored dimmer is fixed, so a new switch with it is the wrong one.
  for (const [index, dimmer] of dimmers.entries()) {
    if (!dimmer.isNameFixed || problems.dimmers[index] === undefined) continue;
    problems.switches[rows.findIndex((row) => row.name.trim() === dimmer.name)] = problems.dimmers[index];
    problems.dimmers[index] = undefined;
  }
  const found = [
    ...groups.map(({ key }, index) => [key, problems.groups[index]] as const),
    ...rows.map(({ key }, index) => [key, problems.switches[index]] as const),
    ...dimmers.map(({ key }, index) => [key, problems.dimmers[index]] as const),
  ];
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
 * Count what is different from the stored groups, switches and dimmers
 *
 * @returns {Changes} The counts.
 */
export function countChanges(): Changes {
  const rows = getAllRows();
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
 * Get the switches whose name has the text that is searched for
 *
 * @returns {Row[]} The rows, in their order: all of them when nothing is searched for.
 */
export function getShownRows(): Row[] {
  const text = view.filter.trim().toLowerCase();
  return view.rows.filter((row) => row.name.toLowerCase().includes(text));
}

/**
 * Get a name no switch or dimmer has, from that of another: `Lamp` gives `Lamp 2`, and `Lamp 2` gives `Lamp 3`
 *
 * @param {string} name The name of the other switch.
 * @returns {string} The name.
 */
export function getNextName(name: string): string {
  const names = new Set([...view.rows, ...view.dimmers].map((row) => row.name.trim()));
  const base = name.trim().replace(/ \d+$/, '');
  let count = 2;
  while (names.has(`${base} ${count}`)) count += 1;
  return `${base} ${count}`;
}
