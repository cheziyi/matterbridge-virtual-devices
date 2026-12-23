/**
 * @file src/virtualSwitch.ts
 * @description This file contains the virtual switch: an on/off device with nothing behind it, which can turn itself off and have a sensor that follows it.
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

import { createHash } from 'node:crypto';

import { bridgedNode, contactSensor, MatterbridgeEndpoint, occupancySensor, onOffPlugInUnit, powerSource } from 'matterbridge';
import { BooleanState, OccupancySensing, OnOff } from 'matterbridge/matter/clusters';

import { getSensorName, type SwitchConfig } from './config.js';

/**
 * Get the serial number of a switch, which is also its endpoint id
 *
 * It is made from the name, so it stays the same between restarts and whatever the order of the switches. It is a hash
 * because Matterbridge takes the spaces and the dots out of an endpoint id, which would make `Lamp 1` and `Lamp1` one.
 *
 * @param {string} name The name of the switch.
 * @returns {string} The serial number, such as `VS-0123456789abcdef`.
 */
export function getSwitchSerial(name: string): string {
  return `VS-${createHash('sha256').update(name).digest('hex').slice(0, 16)}`;
}

/**
 * Create the sensor of a switch, a device of its own that detects nothing yet
 *
 * A motion sensor and a contact sensor have serial numbers of their own, so changing one into the other makes a new
 * device: a Matter app does not expect a device it knows to become another one.
 *
 * @param {SwitchConfig} config The switch.
 * @param {number} vendorId The vendor id of the bridge.
 * @returns {MatterbridgeEndpoint | undefined} The endpoint, or undefined for a switch without a sensor.
 */
function createSensorEndpoint(config: SwitchConfig, vendorId: number): MatterbridgeEndpoint | undefined {
  if (config.sensor === 'none') return undefined;
  const isMotion = config.sensor === 'motion';
  const serial = `${getSwitchSerial(config.name)}-${isMotion ? 'M' : 'C'}`;
  const endpoint = new MatterbridgeEndpoint([isMotion ? occupancySensor : contactSensor, bridgedNode, powerSource], { id: serial })
    .createDefaultIdentifyClusterServer()
    .createDefaultBridgedDeviceBasicInformationClusterServer(
      getSensorName(config.name),
      serial,
      vendorId,
      'Matterbridge',
      isMotion ? 'Virtual Motion Sensor' : 'Virtual Contact Sensor',
    )
    .createDefaultPowerSourceWiredClusterServer();
  if (isMotion) endpoint.createDefaultOccupancySensingClusterServer(false);
  else endpoint.createDefaultBooleanStateClusterServer(true);
  return endpoint.addRequiredClusters();
}

/** A virtual switch: its Matter endpoint, the timer that turns it off, and its sensor when it has one. */
export class VirtualSwitch {
  /** The endpoints to register, in order: the sensor first, so that it is there when the switch is turned on. */
  readonly endpoints: readonly MatterbridgeEndpoint[];
  /** An outlet, the on/off device type every Matter app shows. */
  private readonly endpoint: MatterbridgeEndpoint;
  private readonly sensor: MatterbridgeEndpoint | undefined;
  private readonly config: SwitchConfig;
  private offTimer: NodeJS.Timeout | undefined;
  // Writes to the sensor run one after the other, so that it ends as the switch does.
  private sensorWrites: Promise<void> = Promise.resolve();

  /**
   * Create the switch and its endpoints, off until Matter restores its last state
   *
   * @param {SwitchConfig} config The switch.
   * @param {number} vendorId The vendor id of the bridge.
   */
  constructor(config: SwitchConfig, vendorId: number) {
    this.config = config;
    const serial = getSwitchSerial(config.name);
    this.endpoint = new MatterbridgeEndpoint([onOffPlugInUnit, bridgedNode, powerSource], { id: serial })
      .createDefaultIdentifyClusterServer()
      .createDefaultBridgedDeviceBasicInformationClusterServer(config.name, serial, vendorId, 'Matterbridge', 'Virtual Switch')
      .createDefaultPowerSourceWiredClusterServer()
      // With the Lighting feature, which an outlet must have.
      .createDefaultOnOffClusterServer(false)
      .addRequiredClusters();
    this.sensor = createSensorEndpoint(config, vendorId);
    this.endpoints = this.sensor === undefined ? [this.endpoint] : [this.sensor, this.endpoint];
    // The attribute, not the commands: it also changes with a toggle, a scene or a write of the plugin itself.
    this.endpoint.subscribeAttribute(OnOff, 'onOff', (isOn: boolean) => this.handleChange(isOn));
  }

  /**
   * Turn off a switch that turns itself off and was still on when Matterbridge stopped, since its timer is gone
   *
   * A switch turned on since this start has a timer, and is left to it. The sensor is brought in line with the switch
   * either way.
   *
   * @returns {Promise<void>} Resolves when the switch is off, or was left as it is, and the sensor shows it.
   */
  async configure(): Promise<void> {
    if (this.config.autoOff && this.offTimer === undefined && this.isOn()) await this.turnOff();
    await this.updateSensor(this.isOn());
  }

  /**
   * Stop the timer
   *
   * @returns {void}
   */
  dispose(): void {
    clearTimeout(this.offTimer);
    this.offTimer = undefined;
  }

  private isOn(): boolean {
    return this.endpoint.getAttribute(OnOff, 'onOff') === true;
  }

  private handleChange(isOn: boolean): void {
    this.endpoint.log.info(`Turned ${isOn ? 'on' : 'off'}`);
    this.dispose();
    void this.updateSensor(isOn);
    if (!isOn || !this.config.autoOff) return;
    this.offTimer = setTimeout(() => {
      this.offTimer = undefined;
      void this.turnOff();
    }, this.config.autoOffAfterInSeconds * 1000);
  }

  private async updateSensor(isDetected: boolean): Promise<void> {
    const { sensor } = this;
    if (sensor === undefined) return;
    this.sensorWrites = this.sensorWrites.then(async () => this.writeSensor(sensor, isDetected));
    await this.sensorWrites;
  }

  private async writeSensor(sensor: MatterbridgeEndpoint, isDetected: boolean): Promise<void> {
    try {
      if (this.config.sensor === 'motion') await sensor.setAttribute(OccupancySensing, 'occupancy', { occupied: isDetected });
      // The state of a contact sensor is true while the contact is closed: it opens when the switch is on.
      else await sensor.setAttribute(BooleanState, 'stateValue', !isDetected);
    } catch (error) {
      sensor.log.error(`Could not follow its switch: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async turnOff(): Promise<void> {
    try {
      await this.endpoint.setAttribute(OnOff, 'onOff', false);
    } catch (error) {
      this.endpoint.log.error(`Could not turn itself off: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
