/**
 * @file src/devices/virtualSwitch.ts
 * @description This file contains the virtual switch: an on/off device with nothing behind it, which can turn itself off.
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

import { type MatterbridgeEndpoint, onOffPlugInUnit } from 'matterbridge';
import { OnOff } from 'matterbridge/matter/clusters';

import type { SwitchConfig } from '../config.js';
import { createSerial, createVirtualEndpoint, type OnOffListener, type OnOffSource, type VirtualDevice } from './virtualDevice.js';

/**
 * Get the serial number of a switch
 *
 * @param {string} name The name of the switch.
 * @returns {string} The serial number, such as `VS-0123456789abcdef`.
 */
export function getSwitchSerial(name: string): string {
  return createSerial('VS', name);
}

/** A virtual switch: an outlet, the on/off device type every Matter app shows, and the timer that turns it off. */
export class VirtualSwitch implements VirtualDevice, OnOffSource {
  readonly endpoint: MatterbridgeEndpoint;
  private readonly config: SwitchConfig;
  private readonly listeners: OnOffListener[] = [];
  private offTimer: NodeJS.Timeout | undefined;

  /**
   * Create the switch and its endpoint, off until Matter restores its last state
   *
   * @param {SwitchConfig} config The switch.
   * @param {number} vendorId The vendor id of the bridge.
   */
  constructor(config: SwitchConfig, vendorId: number) {
    this.config = config;
    this.endpoint = createVirtualEndpoint(onOffPlugInUnit, { name: config.name, serial: getSwitchSerial(config.name), productName: 'Virtual Switch', vendorId })
      // With the Lighting feature, which an outlet must have.
      .createDefaultOnOffClusterServer(false)
      .addRequiredClusters();
    // The attribute, not the commands: it also changes with a toggle, a scene or a write of the plugin itself.
    this.endpoint.subscribeAttribute(OnOff, 'onOff', (isOn: boolean) => this.handleChange(isOn));
  }

  /**
   * Hear whether the switch is on: at each change, and once when it is configured
   *
   * @param {OnOffListener} listener Called with true when the switch is on. It handles its own errors.
   * @returns {void}
   */
  onChange(listener: OnOffListener): void {
    this.listeners.push(listener);
  }

  /**
   * Turn off a switch that turns itself off and was still on when Matterbridge stopped, since its timer is gone
   *
   * A switch turned on since this start has a timer, and is left to it. The listeners hear the state either way, which
   * Matter restored without a change.
   *
   * @returns {Promise<void>} Resolves when the switch is off, or was left as it is, and the listeners are done.
   */
  async configure(): Promise<void> {
    if (this.config.autoOff && this.offTimer === undefined && this.isOn()) await this.turnOff();
    await this.notify(this.isOn());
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
    void this.notify(isOn);
    if (!isOn || !this.config.autoOff) return;
    this.offTimer = setTimeout(() => {
      this.offTimer = undefined;
      void this.turnOff();
    }, this.config.autoOffAfterInSeconds * 1000);
  }

  private async notify(isOn: boolean): Promise<void> {
    await Promise.all(this.listeners.map(async (listener) => listener(isOn)));
  }

  private async turnOff(): Promise<void> {
    try {
      await this.endpoint.setAttribute(OnOff, 'onOff', false);
    } catch (error) {
      this.endpoint.log.error(`Could not turn itself off: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
