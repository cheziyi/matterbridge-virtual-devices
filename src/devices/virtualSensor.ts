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

import { contactSensor, type MatterbridgeEndpoint, occupancySensor } from 'matterbridge';
import { BooleanState, OccupancySensing } from 'matterbridge/matter/clusters';

import type { EndpointIds } from './endpointIds.js';
import { createVirtualEndpoint, type DeviceIdentity, type VirtualDevice } from './virtualDevice.js';

/** What a virtual sensor detects. */
export type VirtualSensorType = 'motion' | 'contact';

/** A virtual sensor. It does not know what makes it detect something: see `createDevices`. */
export class VirtualSensor implements VirtualDevice {
  readonly endpoint: MatterbridgeEndpoint;
  private readonly type: VirtualSensorType;
  // Writes run one after the other, so that the sensor ends with the last one.
  private writes: Promise<void> = Promise.resolve();

  /**
   * Create the sensor and its endpoint, which detects nothing yet
   *
   * A motion sensor and a contact sensor have serial numbers of their own, so changing one into the other makes a new
   * device: a Matter app does not expect a device it knows to become another one.
   *
   * @param {VirtualSensorType} type What the sensor detects.
   * @param {{ name: string; stableName: string }} names The name of the sensor, and its first one, which never changes.
   * @param {string} baseSerial What its serial number starts with, which the letter of its type follows.
   * @param {number} vendorId The vendor id of the bridge.
   * @param {EndpointIds} ids Gives the endpoint its id.
   */
  constructor(type: VirtualSensorType, names: { name: string; stableName: string }, baseSerial: string, vendorId: number, ids: EndpointIds) {
    this.type = type;
    const identity: Omit<DeviceIdentity, 'serial' | 'productName'> = { ...names, vendorId, ids };
    this.endpoint =
      type === 'motion'
        ? createVirtualEndpoint(occupancySensor, { ...identity, serial: `${baseSerial}-M`, productName: 'Virtual Motion Sensor' }).createDefaultOccupancySensingClusterServer(false)
        : createVirtualEndpoint(contactSensor, { ...identity, serial: `${baseSerial}-C`, productName: 'Virtual Contact Sensor' }).createDefaultBooleanStateClusterServer(true);
    this.endpoint.addRequiredClusters();
  }

  /**
   * Set whether the sensor detects something: motion, or an open contact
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
      if (this.type === 'motion') await this.endpoint.setAttribute(OccupancySensing, 'occupancy', { occupied: isDetected });
      // The state of a contact sensor is true while the contact is closed.
      else await this.endpoint.setAttribute(BooleanState, 'stateValue', !isDetected);
    } catch (error) {
      this.endpoint.log.error(`Could not change what it detects: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
