/**
 * @file src/config.ts
 * @description This file contains the configuration of the virtual devices and its validation.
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

import { randomUUID } from 'node:crypto';

import type { BasePlatformConfig } from 'matterbridge';
import { isValidArray, isValidBoolean, isValidNumber, isValidObject, isValidString } from 'matterbridge/utils';

import {
  defaultAutoOffInSeconds,
  getByteLength,
  getSensorName,
  maxAutoOffInSeconds,
  maxNameLengthInBytes,
  minAutoOffInSeconds,
  type SensorType,
  sensorTypes,
  type SwitchSettings,
} from './switchRules.js';

/** The longest id of a switch, in characters. */
const maxIdLength = 64;

/** The configuration of the platform, as Matterbridge stores it. */
export type VirtualDevicesPlatformConfig = BasePlatformConfig & {
  /** Each a `SwitchConfig`, or what an edit by hand left there: see `parseDeviceConfigs`. */
  switches?: unknown[];
};

/** A virtual switch, with every setting valid. */
export interface SwitchConfig extends SwitchSettings {
  /** What the switch is known by in Matter, whatever its name: its first name, or a UUID when another switch has that one. */
  id: string;
}

/** A switch as it is stored, valid or not, for the setup page to show and correct. */
export interface StoredSwitch extends SwitchSettings {
  /** Left out for a switch that has none of its own yet: it gets one when it is saved. */
  id?: string;
}

/** The virtual devices of a configuration, by kind, each with every setting valid and a name no other one has. */
export interface DeviceConfigs {
  switches: SwitchConfig[];
}

/**
 * Read how long a switch stays on
 *
 * Edge cases:
 *  - left out or not a number -> 1 second
 *  - out of range -> the nearest limit, 0.1 seconds or one day
 *
 * @param {unknown} value The configured value, in seconds.
 * @param {string} name The name of the switch, for the warnings.
 * @param {(message: string) => void} [warn] Reports a value that was replaced.
 * @returns {number} The time in seconds, from 0.1 to 86400.
 */
function parseAutoOffTime(value: unknown, name: string, warn?: (message: string) => void): number {
  if (value === undefined) return defaultAutoOffInSeconds;
  if (!isValidNumber(value)) {
    warn?.(`The auto off time of the switch "${name}" is not a number: using ${defaultAutoOffInSeconds} s`);
    return defaultAutoOffInSeconds;
  }
  const clamped = Math.min(Math.max(value, minAutoOffInSeconds), maxAutoOffInSeconds);
  if (clamped !== value) warn?.(`The auto off time of the switch "${name}" is out of range: using ${clamped} s`);
  return clamped;
}

/**
 * Read whether a switch turns itself off
 *
 * Edge cases:
 *  - left out -> it does
 *  - not true or false -> it does, with a warning
 *
 * @param {unknown} value The configured value.
 * @param {string} name The name of the switch, for the warning.
 * @param {(message: string) => void} [warn] Reports a value that was replaced.
 * @returns {boolean} Whether it turns itself off.
 */
function parseAutoOff(value: unknown, name: string, warn?: (message: string) => void): boolean {
  if (isValidBoolean(value)) return value;
  if (value !== undefined) warn?.(`The auto off setting of the switch "${name}" is not true or false: the switch turns itself off`);
  return true;
}

/**
 * Read which sensor a switch has
 *
 * Edge cases:
 *  - left out -> none
 *  - not a sensor the plugin knows -> none, with a warning
 *
 * @param {unknown} value The configured value.
 * @param {string} name The name of the switch, for the warning.
 * @param {(message: string) => void} [warn] Reports a value that was replaced.
 * @returns {SensorType} The sensor.
 */
function parseSensorType(value: unknown, name: string, warn?: (message: string) => void): SensorType {
  if (value === undefined) return 'none';
  const sensor = sensorTypes.find((type) => type === value);
  if (sensor === undefined) warn?.(`The sensor of the switch "${name}" is not one of ${sensorTypes.join(', ')}: it gets none`);
  return sensor ?? 'none';
}

/**
 * Read a name as it is configured
 *
 * @param {unknown} value The configured value.
 * @returns {string} The name without the spaces around it: empty when there is none.
 */
function readName(value: unknown): string {
  return isValidString(value) ? value.trim() : '';
}

/**
 * Read the name of a device, and claim it
 *
 * Edge cases:
 *  - no name, a name longer than 32 bytes or a name another device has -> undefined, with a warning
 *
 * @param {unknown} value The configured value.
 * @param {string} kind What the device is, such as `switch`, for the warnings.
 * @param {number} position The place of the device in its list, from 1, for the warning of a device without a name.
 * @param {Set<string>} names The names of the devices so far, of every kind, which the name is added to.
 * @param {(message: string) => void} warn Reports a device to leave out.
 * @returns {string | undefined} The name, or undefined for a device to leave out.
 */
function claimName(value: unknown, kind: string, position: number, names: Set<string>, warn: (message: string) => void): string | undefined {
  const name = readName(value);
  if (name === '') {
    warn(`The ${kind} at position ${position} in the configuration has no name: it is left out`);
  } else if (getByteLength(name) > maxNameLengthInBytes) {
    warn(`The name of the ${kind} "${name}" is longer than the ${maxNameLengthInBytes} bytes Matter takes: it is left out`);
  } else if (names.has(name)) {
    warn(`More than one device is named "${name}": only the first one is created`);
  } else {
    names.add(name);
    return name;
  }
  return undefined;
}

/**
 * Take away each sensor whose name another device has, since Matterbridge does not register two devices of one name
 *
 * @param {SwitchConfig[]} switches The switches.
 * @param {Set<string>} names The names of the devices of every kind, which the names of the sensors are added to.
 * @param {(message: string) => void} warn Reports each sensor taken away.
 * @returns {SwitchConfig[]} The switches, in the same order.
 */
function withoutSensorNameClashes(switches: SwitchConfig[], names: Set<string>, warn: (message: string) => void): SwitchConfig[] {
  return switches.map((config) => {
    if (config.sensor === 'none') return config;
    const sensorName = getSensorName(config.name);
    if (names.has(sensorName)) {
      warn(`The sensor of the switch "${config.name}" would be named "${sensorName}", as another device is: it is left out`);
      return { ...config, sensor: 'none' };
    }
    names.add(sensorName);
    return config;
  });
}

/**
 * Read the entries of the configured list of switches
 *
 * @param {unknown} value The configured list.
 * @returns {Record<string, unknown>[]} Each entry, empty for one that is not an object. No entries when there is no list.
 */
function readEntries(value: unknown): Record<string, unknown>[] {
  return isValidArray(value) ? value.map((item) => (isValidObject(item) ? { ...item } : {})) : [];
}

/**
 * Read the id of each switch
 *
 * A switch without an id, as one added by hand, is known by its name.
 *
 * Edge cases:
 *  - no id, and a name that is the id of another switch, which had that name before -> undefined
 *  - the id of a switch before it -> undefined
 *
 * @param {Record<string, unknown>[]} entries The configured switches.
 * @returns {(string | undefined)[]} The id of each, in the same order.
 */
function readIds(entries: Record<string, unknown>[]): (string | undefined)[] {
  const ownIds = entries.map((entry) => (isValidString(entry.id, 1, maxIdLength) ? entry.id : undefined));
  const claimed = new Set<string>();
  return entries.map((entry, index) => {
    const name = readName(entry.name);
    const id = ownIds[index] ?? (name === '' || ownIds.includes(name) ? undefined : name);
    const isFree = id !== undefined && !claimed.has(id);
    if (isFree) claimed.add(id);
    return isFree ? id : undefined;
  });
}

/**
 * Read the virtual switches from the configuration
 *
 * Edge cases:
 *  - no list -> no switches
 *  - a switch without a valid name of its own -> left out, with a warning: see `claimName`
 *  - a switch without an id of its own -> left out, with a warning: see `readIds`
 *  - a switch that does not say whether it turns itself off -> it does
 *
 * @param {unknown} value The configured list.
 * @param {Set<string>} names The names of the devices so far, which those of the switches are added to.
 * @param {(message: string) => void} warn Reports each switch left out and each value replaced.
 * @returns {SwitchConfig[]} The valid switches, in the configured order.
 */
function parseSwitchConfigs(value: unknown, names: Set<string>, warn: (message: string) => void): SwitchConfig[] {
  if (value !== undefined && !isValidArray(value)) warn('The switches in the configuration are not a list: no switch is created');
  const entries = readEntries(value);
  const ids = readIds(entries);
  const switches: SwitchConfig[] = [];
  for (const [index, entry] of entries.entries()) {
    const name = claimName(entry.name, 'switch', index + 1, names, warn);
    if (name === undefined) continue;
    const id = ids[index];
    if (id === undefined) {
      warn(`The switch "${name}" has the id of another switch, or a name another switch had before: it is left out until the switches are saved in the setup page`);
      continue;
    }
    switches.push({
      id,
      name,
      autoOff: parseAutoOff(entry.autoOff, name, warn),
      autoOffAfterInSeconds: parseAutoOffTime(entry.autoOffAfterInSeconds, name, warn),
      sensor: parseSensorType(entry.sensor, name, warn),
    });
  }
  return switches;
}

/**
 * Read the stored switches for the setup page, with those the plugin leaves out, so that they can be corrected
 *
 * @param {unknown} value The configured list.
 * @returns {StoredSwitch[]} The switches, in the configured order. A setting that is not valid has the value the plugin uses for it.
 */
export function readStoredSwitches(value: unknown): StoredSwitch[] {
  const entries = readEntries(value);
  const ids = readIds(entries);
  return entries.map((entry, index) => {
    const id = ids[index];
    const name = readName(entry.name);
    return {
      ...(id === undefined ? {} : { id }),
      name,
      autoOff: parseAutoOff(entry.autoOff, name),
      autoOffAfterInSeconds: parseAutoOffTime(entry.autoOffAfterInSeconds, name),
      sensor: parseSensorType(entry.sensor, name),
    };
  });
}

/**
 * Give each switch that is about to be stored an id
 *
 * A switch keeps the id it is stored with, so that it stays the same device under a new name. A new one is known by its
 * name, as one added by hand is, unless that is the id of another switch.
 *
 * @param {readonly StoredSwitch[]} switches The switches to store.
 * @param {ReadonlySet<string>} storedIds The ids of the switches stored so far. Any other id is not taken over.
 * @returns {SwitchConfig[]} The switches, in the same order.
 */
export function assignIds(switches: readonly StoredSwitch[], storedIds: ReadonlySet<string>): SwitchConfig[] {
  const used = new Set<string>();
  const kept = switches.map(({ id }) => {
    const isKept = id !== undefined && storedIds.has(id) && !used.has(id);
    if (isKept) used.add(id);
    return isKept ? id : undefined;
  });
  return switches.map((config, index) => {
    const id = kept[index] ?? (used.has(config.name) ? randomUUID() : config.name);
    used.add(id);
    return { ...config, id };
  });
}

/**
 * Read the virtual devices from the configuration
 *
 * Every kind of device shares one set of names. The sensors claim theirs last, so that a device the user named goes
 * before a sensor named after its switch.
 *
 * @param {{ switches?: unknown }} config The configuration, with a list for each kind of device.
 * @param {(message: string) => void} warn Reports each device left out and each value replaced.
 * @returns {DeviceConfigs} The valid devices, in the configured order.
 */
export function parseDeviceConfigs(config: { switches?: unknown }, warn: (message: string) => void): DeviceConfigs {
  const names = new Set<string>();
  const switches = parseSwitchConfigs(config.switches, names, warn);
  return { switches: withoutSensorNameClashes(switches, names, warn) };
}
