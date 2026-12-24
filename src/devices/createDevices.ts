/**
 * @file src/devices/createDevices.ts
 * @description This file creates the virtual devices of a configuration and links those that follow another one.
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

import { getSensorName, type SensorType, type Setup } from '../switchRules.js';
import type { EndpointIds } from './endpointIds.js';
import type { OnOffSource, VirtualDevice } from './virtualDevice.js';
import { VirtualDimmer } from './virtualDimmer.js';
import { VirtualPauseSwitch } from './virtualPauseSwitch.js';
import { VirtualSensor } from './virtualSensor.js';
import { getSwitchSerial, VirtualSwitch } from './virtualSwitch.js';

/**
 * Create the sensor that follows a device: it detects something for as long as the device is on
 *
 * This is the only place that knows both. Any device that is on or off can have such a sensor.
 *
 * @param {OnOffSource} source The device to follow.
 * @param {{ name: string; sensor: SensorType }} config The name of that device, and the sensor it has.
 * @param {string} baseSerial The serial number of that device, which the one of the sensor starts with.
 * @param {number} vendorId The vendor id of the bridge.
 * @param {EndpointIds} ids Gives each endpoint its id.
 * @returns {VirtualDevice[]} The sensor, or nothing for a device without one.
 */
function createLinkedSensor(source: OnOffSource, config: { name: string; sensor: SensorType }, baseSerial: string, vendorId: number, ids: EndpointIds): VirtualDevice[] {
  if (config.sensor === 'none') return [];
  const sensor = new VirtualSensor(config.sensor, getSensorName(config.name), baseSerial, vendorId, ids);
  source.onChange(async (isOn) => sensor.setDetected(isOn));
  return [sensor];
}

/**
 * Create the virtual devices of a configuration
 *
 * @param {Setup} setup The groups, the switches and the dimmers, each valid.
 * @param {number} vendorId The vendor id of the bridge.
 * @param {EndpointIds} ids Gives each endpoint its id.
 * @returns {VirtualDevice[]} The devices, in the order to register them: the switches that pause a group first, and a sensor before the device it follows, so that each is there when that is turned on.
 */
export function createDevices(setup: Setup, vendorId: number, ids: EndpointIds): VirtualDevice[] {
  const pauseSwitches = new Map(setup.groups.filter(({ pauseSwitch }) => pauseSwitch).map(({ name }) => [name, new VirtualPauseSwitch(name, vendorId, ids)]));
  const getPause = ({ group }: { group?: string }): (() => boolean) => {
    const pauseSwitch = group === undefined ? undefined : pauseSwitches.get(group);
    return () => pauseSwitch?.isPaused() === true;
  };
  const switches = setup.switches.flatMap((config) => {
    const virtualSwitch = new VirtualSwitch(config, vendorId, ids, getPause(config));
    return [...createLinkedSensor(virtualSwitch, config, getSwitchSerial(config.name), vendorId, ids), virtualSwitch];
  });
  const dimmers = setup.dimmers.map((config) => new VirtualDimmer(config, vendorId, ids, getPause(config)));
  return [...pauseSwitches.values(), ...switches, ...dimmers];
}
