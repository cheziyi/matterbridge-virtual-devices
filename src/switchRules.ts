/**
 * @file src/switchRules.ts
 * @description This file contains what a valid switch, dimmer or group is, for the plugin and for the setup page. It runs in Node.js and in the browser, so it imports nothing.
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

/** The longest device name Matter takes, in bytes of UTF-8. */
export const maxNameLengthInBytes = 32;

/** How long a switch stays on when its configuration does not say, in seconds. */
export const defaultAutoOffInSeconds = 1;

/** The shortest time a switch can stay on, in seconds. */
export const minAutoOffInSeconds = 0.1;

/** The longest time a switch can stay on, in seconds: one day. */
export const maxAutoOffInSeconds = 86_400;

/** The sensors a switch can have, or none. */
export const sensorTypes = ['none', 'motion', 'contact', 'leak', 'freeze', 'rain', 'smoke', 'carbonMonoxide'] as const;

/** The sensor of a switch. */
export type SensorType = (typeof sensorTypes)[number];

/** What follows the name of a switch in the name of its sensor. */
const sensorNameSuffix = ' Sensor';

/** What follows the name of a group in the name of the switch that pauses it. */
const pauseSwitchNameSuffix = ' Paused';

/** What the user sets of a switch. */
export interface SwitchSettings {
  /** The name of the switch in the Matter apps. */
  name: string;
  /** Whether the switch turns itself off after it was turned on. */
  autoOff: boolean;
  /** How long the switch stays on, in seconds. Not used without `autoOff`. */
  autoOffAfterInSeconds: number;
  /** The sensor that detects something for as long as the switch is on, a device of its own in Matter. */
  sensor: SensorType;
  /** The name of the group the switch is in. Left out for a switch in no group. */
  group?: string;
}

/** What the user sets of a dimmer. Its brightness is set in the Matter apps, and Matter keeps it. */
export interface DimmerSettings {
  /** The name of the dimmer in the Matter apps. */
  name: string;
  /** The name of the group the dimmer is in. Left out for a dimmer in no group. */
  group?: string;
}

/** What the user sets of a group of switches and dimmers. A group is no device: what it adds to Matter is set by a field of its own. */
export interface GroupSettings {
  /** The name of the group. */
  name: string;
  /** Whether the group has a switch in Matter that pauses the switches and the dimmers in it: while it is on, they stay as they are. */
  pauseSwitch: boolean;
}

/** Everything the user sets up. */
export interface Setup {
  groups: GroupSettings[];
  switches: SwitchSettings[];
  dimmers: DimmerSettings[];
}

/**
 * Get how long a text is in UTF-8, as Matter counts it
 *
 * @param {string} text The text.
 * @returns {number} The length in bytes.
 */
export function getByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/**
 * Add a suffix to a name, for the name of a device that belongs to another
 *
 * @param {string} name The name.
 * @param {string} suffix The suffix.
 * @returns {string} The new name. When it would be longer than 32 bytes, the name is cut short, never the suffix.
 */
function addSuffix(name: string, suffix: string): string {
  let cut = '';
  for (const character of name) {
    if (getByteLength(cut + character + suffix) > maxNameLengthInBytes) break;
    cut += character;
  }
  return cut.trimEnd() + suffix;
}

/**
 * Get the name of the sensor of a switch
 *
 * @param {string} name The name of the switch.
 * @returns {string} The name, such as `Doorbell Sensor`: at most 32 bytes.
 */
export function getSensorName(name: string): string {
  return addSuffix(name, sensorNameSuffix);
}

/**
 * Get the name of the switch that pauses a group
 *
 * @param {string} name The name of the group.
 * @returns {string} The name, such as `Doorbells Paused`: at most 32 bytes.
 */
export function getPauseSwitchName(name: string): string {
  return addSuffix(name, pauseSwitchNameSuffix);
}

/**
 * Tell what is wrong with a name, whatever the others are
 *
 * @param {string} name The name, without spaces around it.
 * @returns {string | undefined} What is wrong, in words for the user, or undefined for a valid name.
 */
function findNameProblem(name: string): string | undefined {
  const length = getByteLength(name);
  const tooLong =
    length === name.length
      ? `The name is ${length} characters long: at most ${maxNameLengthInBytes} fit`
      : `The name is too long: it takes ${length} of ${maxNameLengthInBytes} bytes, as accented letters, emoji and other scripts take 2 to 4 each`;
  if (length > maxNameLengthInBytes) return tooLong;
  return name === '' ? 'Enter a name' : undefined;
}

/**
 * Tell what is wrong with the time of a switch
 *
 * @param {SwitchSettings} settings The switch.
 * @returns {string | undefined} What is wrong, in words for the user, or undefined for a valid time or one that is not used.
 */
function findTimeProblem(settings: SwitchSettings): string | undefined {
  // Not a number fails both comparisons.
  const isValid = settings.autoOffAfterInSeconds >= minAutoOffInSeconds && settings.autoOffAfterInSeconds <= maxAutoOffInSeconds;
  return settings.autoOff && !isValid ? `Enter a time from ${minAutoOffInSeconds} to ${maxAutoOffInSeconds} seconds` : undefined;
}

/**
 * Tell what is wrong with each group, switch and dimmer
 *
 * Every device needs a name of its own. The switches go first, then the dimmers, then the switches that pause
 * the groups and then the sensors, which are named after the others. A group is no device, so it can have the name of one.
 *
 * @param {Setup} setup The groups, the switches and the dimmers.
 * @returns {{ groups: (string | undefined)[]; switches: (string | undefined)[]; dimmers: (string | undefined)[] }} What is wrong with each, in the same order: undefined for a valid one.
 */
export function findProblems(setup: Setup): { groups: (string | undefined)[]; switches: (string | undefined)[]; dimmers: (string | undefined)[] } {
  const groupNames = new Set<string>();
  const deviceNames = new Set<string>();
  const claimLinkedName = (kind: string, name: string): string | undefined => {
    const problem = deviceNames.has(name) ? `Its ${kind} would be named "${name}", as another device is` : undefined;
    deviceNames.add(name);
    return problem;
  };
  const claimDeviceName = (settings: { name: string }, otherProblem?: string): string | undefined => {
    const name = settings.name.trim();
    const problem = findNameProblem(name) ?? otherProblem ?? (deviceNames.has(name) ? 'Another switch or dimmer has this name' : undefined);
    if (name !== '') deviceNames.add(name);
    return problem;
  };
  const switches = setup.switches.map((settings) => claimDeviceName(settings, findTimeProblem(settings)));
  const dimmers = setup.dimmers.map((settings) => claimDeviceName(settings));
  const groups = setup.groups.map((settings) => {
    const name = settings.name.trim();
    const problem = findNameProblem(name) ?? (groupNames.has(name) ? 'Another group has this name' : undefined);
    groupNames.add(name);
    return problem ?? (settings.pauseSwitch ? claimLinkedName('pause switch', getPauseSwitchName(name)) : undefined);
  });
  return {
    groups,
    dimmers,
    switches: setup.switches.map((settings, index) => switches[index] ?? (settings.sensor === 'none' ? undefined : claimLinkedName('sensor', getSensorName(settings.name.trim())))),
  };
}
