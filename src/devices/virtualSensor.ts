/**
 * @file src/devices/virtualSensor.ts
 * @description This file contains the virtual sensor: a motion or a contact sensor that detects what it is told to.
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

import {
  contactSensor,
  type DeviceTypeDefinition,
  type MatterbridgeEndpoint,
  occupancySensor,
  rainSensor,
  smokeCoAlarm,
  waterFreezeDetector,
  waterLeakDetector,
} from 'matterbridge';
import { BooleanState, OccupancySensing, SmokeCoAlarm } from 'matterbridge/matter/clusters';

import type { SensorType } from '../switchRules.js';
import type { EndpointIds } from './endpointIds.js';
import { createVirtualEndpoint, type VirtualDevice } from './virtualDevice.js';

/** What a virtual sensor detects. */
export type VirtualSensorType = Exclude<SensorType, 'none'>;

/** What makes a kind of sensor what it is in Matter. */
interface SensorKind {
  /** What the sensor is in Matter. */
  deviceType: DeviceTypeDefinition;
  /** What ends its serial number, different for each kind. */
  serialSuffix: string;
  /** What the sensor is, in words: at most 32 bytes. */
  productName: string;
  /** Adds the cluster that tells what the sensor detects, which is nothing yet. */
  addCluster: (endpoint: MatterbridgeEndpoint) => void;
  /** Sets whether the sensor detects something. */
  write: (endpoint: MatterbridgeEndpoint, isDetected: boolean) => Promise<void>;
}

/**
 * Describe a kind of sensor that is only true or false in Matter
 *
 * @param {DeviceTypeDefinition} deviceType What the sensor is in Matter.
 * @param {string} serialSuffix What ends its serial number.
 * @param {string} productName What the sensor is, in words.
 * @param {boolean} [detectedState] The state that stands for detecting something.
 * @returns {SensorKind} The kind of sensor.
 */
function createBooleanKind(deviceType: DeviceTypeDefinition, serialSuffix: string, productName: string, detectedState = true): SensorKind {
  return {
    deviceType,
    serialSuffix,
    productName,
    addCluster: (endpoint) => endpoint.createDefaultBooleanStateClusterServer(!detectedState),
    write: async (endpoint, isDetected): Promise<void> => {
      await endpoint.setAttribute(BooleanState, 'stateValue', isDetected === detectedState);
    },
  };
}

/**
 * Set whether a smoke or a carbon monoxide alarm goes off, and report it as Matter asks for: with an event at each change
 *
 * Edge cases:
 *  - the alarm is as it should be, such as after a restart -> no event, which could notify again
 *  - it still shows a self-test that a restart cut short -> it shows its state again, without an event
 *
 * @param {MatterbridgeEndpoint} endpoint The endpoint of the alarm.
 * @param {'smoke' | 'co'} substance What the alarm is for.
 * @param {boolean} isDetected True to have it go off.
 * @returns {Promise<void>} Resolves when it is reported.
 */
async function writeAlarm(endpoint: MatterbridgeEndpoint, substance: 'smoke' | 'co', isDetected: boolean): Promise<void> {
  const { AlarmState, ExpressedState } = SmokeCoAlarm;
  const attribute = `${substance}State` as const;
  const state = isDetected ? AlarmState.Critical : AlarmState.Normal;
  const alarm = substance === 'smoke' ? ExpressedState.SmokeAlarm : ExpressedState.CoAlarm;
  const expressedState = isDetected ? alarm : ExpressedState.Normal;
  if (endpoint.getAttribute(SmokeCoAlarm, attribute) === state) {
    if (endpoint.getAttribute(SmokeCoAlarm, 'testInProgress') !== true) await endpoint.setAttribute(SmokeCoAlarm, 'expressedState', expressedState);
    return;
  }
  await endpoint.setCluster(SmokeCoAlarm, { [attribute]: state, expressedState });
  if (isDetected) await endpoint.triggerEvent(SmokeCoAlarm, `${substance}Alarm`, { alarmSeverityLevel: AlarmState.Critical });
  // oxlint-disable-next-line unicorn/no-useless-undefined -- the event has no payload, and the parameter is required
  else await endpoint.triggerEvent(SmokeCoAlarm, 'allClear', undefined);
}

/** Each kind of sensor. A serial number must never change: with another one, the sensor is a new device for the Matter apps. */
const sensorKinds: Readonly<Record<VirtualSensorType, SensorKind>> = {
  motion: {
    deviceType: occupancySensor,
    serialSuffix: 'M',
    productName: 'Virtual Motion Sensor',
    addCluster: (endpoint) => endpoint.createDefaultOccupancySensingClusterServer(false),
    write: async (endpoint, isDetected) => {
      await endpoint.setAttribute(OccupancySensing, 'occupancy', { occupied: isDetected });
    },
  },
  // The state of a contact sensor is true while the contact is closed.
  contact: createBooleanKind(contactSensor, 'C', 'Virtual Contact Sensor', false),
  leak: createBooleanKind(waterLeakDetector, 'L', 'Virtual Leak Sensor'),
  freeze: createBooleanKind(waterFreezeDetector, 'F', 'Virtual Freeze Sensor'),
  rain: createBooleanKind(rainSensor, 'R', 'Virtual Rain Sensor'),
  smoke: {
    deviceType: smokeCoAlarm,
    serialSuffix: 'S',
    productName: 'Virtual Smoke Alarm',
    addCluster: (endpoint) => endpoint.createSmokeOnlySmokeCOAlarmClusterServer(),
    write: async (endpoint, isDetected) => writeAlarm(endpoint, 'smoke', isDetected),
  },
  carbonMonoxide: {
    deviceType: smokeCoAlarm,
    serialSuffix: 'CO',
    productName: 'Virtual Carbon Monoxide Alarm',
    addCluster: (endpoint) => endpoint.createCoOnlySmokeCOAlarmClusterServer(),
    write: async (endpoint, isDetected) => writeAlarm(endpoint, 'co', isDetected),
  },
};

/** A virtual sensor. It does not know what makes it detect something: see `createDevices`. */
export class VirtualSensor implements VirtualDevice {
  readonly endpoint: MatterbridgeEndpoint;
  private readonly kind: SensorKind;
  // Writes run one after the other, so that the sensor ends with the last one.
  private writes: Promise<void> = Promise.resolve();

  /**
   * Create the sensor and its endpoint, which detects nothing yet
   *
   * Each kind of sensor has a serial number of its own, so changing one into another makes a new device: a Matter app
   * does not expect a device it knows to become another one.
   *
   * @param {VirtualSensorType} type What the sensor detects.
   * @param {string} name The name of the sensor.
   * @param {string} baseSerial What its serial number starts with, which the suffix of its kind follows.
   * @param {number} vendorId The vendor id of the bridge.
   * @param {EndpointIds} ids Gives the endpoint its id.
   */
  constructor(type: VirtualSensorType, name: string, baseSerial: string, vendorId: number, ids: EndpointIds) {
    this.kind = sensorKinds[type];
    const { deviceType, serialSuffix, productName, addCluster } = this.kind;
    this.endpoint = createVirtualEndpoint(deviceType, { name, serial: `${baseSerial}-${serialSuffix}`, productName, vendorId, ids });
    addCluster(this.endpoint);
    this.endpoint.addRequiredClusters();
  }

  /**
   * Set whether the sensor detects something: motion, an open contact, or what else its kind is for
   *
   * A failure is logged, never thrown.
   *
   * @param {boolean} isDetected True to detect it.
   * @returns {Promise<void>} Resolves when the sensor shows it.
   */
  async setDetected(isDetected: boolean): Promise<void> {
    this.writes = this.writes.then(async () => this.write(isDetected));
    await this.writes;
  }

  private async write(isDetected: boolean): Promise<void> {
    try {
      await this.kind.write(this.endpoint, isDetected);
    } catch (error) {
      this.endpoint.log.error(`Could not change what it detects: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
