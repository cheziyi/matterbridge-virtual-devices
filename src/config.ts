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

import type { BasePlatformConfig } from 'matterbridge';
import { isValidArray, isValidBoolean, isValidNumber, isValidObject, isValidString } from 'matterbridge/utils';

import {
  defaultAutoOffInSeconds,
  type DimmerSettings,
  getByteLength,
  getPauseSwitchName,
  type GroupSettings,
  getSensorName,
  maxAutoOffInSeconds,
  maxNameLengthInBytes,
  minAutoOffInSeconds,
  type SensorType,
  type Setup,
  sensorTypes,
  type SwitchSettings,
} from './switchRules.js';

/** The configuration of the platform, as Matterbridge stores it. */
export type VirtualDevicesPlatformConfig = BasePlatformConfig & {
  /** Each a `SwitchSettings`, or what an edit by hand left there: see `parseSetup`. */
  switches?: unknown[];
  /** Each a `DimmerSettings`, likewise. Left out without any. */
  dimmers?: unknown[];
  /** Each a `GroupSettings`, likewise. Left out without any. */
  groups?: unknown[];
};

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
 * Read the name of a switch, a dimmer or a group, and claim it
 *
 * Edge cases:
 *  - no name, a name longer than 32 bytes or a name another one has -> undefined, with a warning
 *
 * @param {unknown} value The configured value.
 * @param {string} kind What has the name, `switch`, `dimmer` or `group`, for the warnings.
 * @param {number} position Its place in its list, from 1, for the warning of one without a name.
 * @param {Set<string>} names The names so far, which the name is added to.
 * @param {(message: string) => void} warn Reports one to leave out.
 * @returns {string | undefined} The name, or undefined for one to leave out.
 */
function claimName(value: unknown, kind: string, position: number, names: Set<string>, warn: (message: string) => void): string | undefined {
  const name = readName(value);
  if (name === '') {
    warn(`The ${kind} at position ${position} in the configuration has no name: it is left out`);
  } else if (getByteLength(name) > maxNameLengthInBytes) {
    warn(`The name of the ${kind} "${name}" is longer than the ${maxNameLengthInBytes} bytes Matter takes: it is left out`);
  } else if (names.has(name)) {
    // The switches and the dimmers share their names.
    warn(`More than one ${kind === 'group' ? kind : 'switch or dimmer'} is named "${name}": only the first one is used`);
  } else {
    names.add(name);
    return name;
  }
  return undefined;
}

/**
 * Read the entries of a configured list
 *
 * @param {unknown} value The configured list.
 * @returns {Record<string, unknown>[]} Each entry, empty for one that is not an object. No entries when there is no list.
 */
function readEntries(value: unknown): Record<string, unknown>[] {
  return isValidArray(value) ? value.map((item) => (isValidObject(item) ? { ...item } : {})) : [];
}

/**
 * Read the settings of a group
 *
 * Edge cases:
 *  - a pause switch left out or not true or false -> none, with a warning when it is there
 *
 * @param {Record<string, unknown>} entry The configured group.
 * @param {string} name Its name.
 * @param {(message: string) => void} [warn] Reports a value that was replaced.
 * @returns {GroupSettings} The group.
 */
function readGroup(entry: Record<string, unknown>, name: string, warn?: (message: string) => void): GroupSettings {
  if (entry.pauseSwitch !== undefined && !isValidBoolean(entry.pauseSwitch)) {
    warn?.(`The pause switch setting of the group "${name}" is not true or false: the group gets none`);
  }
  return { name, pauseSwitch: entry.pauseSwitch === true };
}

/**
 * Read which group a switch or a dimmer is in
 *
 * Edge cases:
 *  - left out -> none
 *  - a group that is not there -> none, with a warning
 *
 * @param {unknown} value The configured value.
 * @param {string} device What it is and its name, such as `switch "Gate"`, for the warning.
 * @param {readonly GroupSettings[]} groups The groups.
 * @param {(message: string) => void} [warn] Reports a value that was left out.
 * @returns {{ group?: string }} The setting, empty for no group.
 */
function readGroupOf(value: unknown, device: string, groups: readonly GroupSettings[], warn?: (message: string) => void): { group?: string } {
  if (value === undefined) return {};
  const group = readName(value);
  if (group !== '' && groups.some((other) => other.name === group)) return { group };
  warn?.(`The group of the ${device} is not one of the groups: it is in none`);
  return {};
}

/**
 * Read the settings of a switch
 *
 * @param {Record<string, unknown>} entry The configured switch.
 * @param {string} name Its name.
 * @param {readonly GroupSettings[]} groups The groups.
 * @param {(message: string) => void} [warn] Reports a value that was replaced.
 * @returns {SwitchSettings} The switch.
 */
function readSwitch(entry: Record<string, unknown>, name: string, groups: readonly GroupSettings[], warn?: (message: string) => void): SwitchSettings {
  return {
    name,
    autoOff: parseAutoOff(entry.autoOff, name, warn),
    autoOffAfterInSeconds: parseAutoOffTime(entry.autoOffAfterInSeconds, name, warn),
    sensor: parseSensorType(entry.sensor, name, warn),
    ...readGroupOf(entry.group, `switch "${name}"`, groups, warn),
  };
}

/**
 * Read the settings of a dimmer
 *
 * @param {Record<string, unknown>} entry The configured dimmer.
 * @param {string} name Its name.
 * @param {readonly GroupSettings[]} groups The groups.
 * @param {(message: string) => void} [warn] Reports a value that was replaced.
 * @returns {DimmerSettings} The dimmer.
 */
function readDimmer(entry: Record<string, unknown>, name: string, groups: readonly GroupSettings[], warn?: (message: string) => void): DimmerSettings {
  return { name, ...readGroupOf(entry.group, `dimmer "${name}"`, groups, warn) };
}

/**
 * Read the stored groups, switches and dimmers for the setup page, with those the plugin leaves out, so that they can be corrected
 *
 * @param {{ groups?: unknown; switches?: unknown; dimmers?: unknown }} config The configuration.
 * @returns {Setup} The groups, the switches and the dimmers, in the configured order. A setting that is not valid has the value the plugin uses for it.
 */
export function readStoredSetup(config: { groups?: unknown; switches?: unknown; dimmers?: unknown }): Setup {
  const groups = readEntries(config.groups).map((entry) => readGroup(entry, readName(entry.name)));
  return {
    groups,
    switches: readEntries(config.switches).map((entry) => readSwitch(entry, readName(entry.name), groups)),
    dimmers: readEntries(config.dimmers).map((entry) => readDimmer(entry, readName(entry.name), groups)),
  };
}

/**
 * Read the groups, the switches and the dimmers from the configuration
 *
 * Every device needs a name of its own. The switches claim theirs first, then the dimmers, then the switches that pause
 * the groups and then the sensors, so that a device the user named goes before one named after another.
 *
 * Edge cases:
 *  - no list -> none of that kind
 *  - a group, a switch or a dimmer without a valid name of its own -> left out, with a warning: see `claimName`
 *  - a pause switch or a sensor whose name another device has -> left out, with a warning
 *
 * @param {{ groups?: unknown; switches?: unknown; dimmers?: unknown }} config The configuration.
 * @param {(message: string) => void} warn Reports each one left out and each value replaced.
 * @returns {Setup} The valid groups, switches and dimmers, in the configured order.
 */
export function parseSetup(config: { groups?: unknown; switches?: unknown; dimmers?: unknown }, warn: (message: string) => void): Setup {
  if (config.groups !== undefined && !isValidArray(config.groups)) warn('The groups in the configuration are not a list: there is no group');
  if (config.switches !== undefined && !isValidArray(config.switches)) warn('The switches in the configuration are not a list: no switch is created');
  if (config.dimmers !== undefined && !isValidArray(config.dimmers)) warn('The dimmers in the configuration are not a list: no dimmer is created');
  const groupNames = new Set<string>();
  const groups = readEntries(config.groups).flatMap((entry, index) => {
    const name = claimName(entry.name, 'group', index + 1, groupNames, warn);
    return name === undefined ? [] : [readGroup(entry, name, warn)];
  });
  const deviceNames = new Set<string>();
  const switches = readEntries(config.switches).flatMap((entry, index) => {
    const name = claimName(entry.name, 'switch', index + 1, deviceNames, warn);
    return name === undefined ? [] : [readSwitch(entry, name, groups, warn)];
  });
  const dimmers = readEntries(config.dimmers).flatMap((entry, index) => {
    const name = claimName(entry.name, 'dimmer', index + 1, deviceNames, warn);
    return name === undefined ? [] : [readDimmer(entry, name, groups, warn)];
  });
  const claimLinkedName = (owner: string, name: string): boolean => {
    const isFree = !deviceNames.has(name);
    if (!isFree) warn(`The ${owner} would be named "${name}", as another device is: it is left out`);
    deviceNames.add(name);
    return isFree;
  };
  for (const group of groups) {
    if (group.pauseSwitch) group.pauseSwitch = claimLinkedName(`pause switch of the group "${group.name}"`, getPauseSwitchName(group.name));
  }
  for (const config of switches) {
    if (config.sensor !== 'none' && !claimLinkedName(`sensor of the switch "${config.name}"`, getSensorName(config.name))) config.sensor = 'none';
  }
  return { groups, switches, dimmers };
}
