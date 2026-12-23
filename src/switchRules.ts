/**
 * @file src/switchRules.ts
 * @description This file contains what a valid switch is, for the plugin and for the setup page. It runs in Node.js and in the browser, so it imports nothing.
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

/** The sensors a switch can have: none, a motion sensor or a contact sensor. */
export const sensorTypes = ['none', 'motion', 'contact'] as const;

/** The sensor of a switch. */
export type SensorType = (typeof sensorTypes)[number];

/** What follows the name of a switch in the name of its sensor. */
const sensorNameSuffix = ' Sensor';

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
 * Get the name of the sensor of a switch
 *
 * Edge cases:
 *  - a result longer than 32 bytes has the name of the switch cut short, never the suffix
 *
 * @param {string} name The name of the switch.
 * @returns {string} The name, such as `Doorbell Sensor`.
 */
export function getSensorName(name: string): string {
  let cut = '';
  for (const character of name) {
    if (getByteLength(cut + character + sensorNameSuffix) > maxNameLengthInBytes) break;
    cut += character;
  }
  return cut.trimEnd() + sensorNameSuffix;
}

/**
 * Tell what is wrong with one switch, whatever the others are
 *
 * @param {SwitchSettings} settings The switch.
 * @returns {string | undefined} What is wrong, in words for the user, or undefined for a valid switch.
 */
// oxlint-disable-next-line eslint/consistent-return -- a valid switch has no problem to return
function findOwnProblem(settings: SwitchSettings): string | undefined {
  const name = settings.name.trim();
  if (name === '') return 'Enter a name';
  const length = getByteLength(name);
  if (length > maxNameLengthInBytes) {
    return length === name.length
      ? `The name is ${length} characters long: at most ${maxNameLengthInBytes} fit`
      : `The name is too long: it takes ${length} of ${maxNameLengthInBytes} bytes, as accented letters, emoji and other scripts take 2 to 4 each`;
  }
  // Not a number fails both comparisons.
  if (settings.autoOff && !(settings.autoOffAfterInSeconds >= minAutoOffInSeconds && settings.autoOffAfterInSeconds <= maxAutoOffInSeconds)) {
    return `Enter a time from ${minAutoOffInSeconds} to ${maxAutoOffInSeconds} seconds`;
  }
}

/**
 * Tell what is wrong with each switch of a list
 *
 * Every device needs a name of its own, the sensors included. The switches go before the sensors, which are named after them.
 *
 * @param {readonly SwitchSettings[]} switches The switches.
 * @returns {(string | undefined)[]} What is wrong with each, in the same order: undefined for a valid switch.
 */
export function findSwitchProblems(switches: readonly SwitchSettings[]): (string | undefined)[] {
  const names = new Set<string>();
  const problems = switches.map((settings) => {
    const name = settings.name.trim();
    const problem = findOwnProblem(settings) ?? (names.has(name) ? 'Another switch has this name' : undefined);
    if (name !== '') names.add(name);
    return problem;
  });
  return switches.map((settings, index) => {
    const isLinked = problems[index] === undefined && settings.sensor !== 'none';
    const sensorName = getSensorName(settings.name.trim());
    if (isLinked && names.has(sensorName)) return `Its sensor would be named "${sensorName}", as another device is`;
    if (isLinked) names.add(sensorName);
    return problems[index];
  });
}
