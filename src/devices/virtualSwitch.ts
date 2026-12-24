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

import { dimmableLight, type MatterbridgeEndpoint, onOffPlugInUnit } from 'matterbridge';
import { OnOff } from 'matterbridge/matter/clusters';
import { Status, StatusResponseError } from 'matterbridge/matter/types';

import type { SwitchSettings, SwitchType } from '../switchRules.js';
import type { EndpointIds } from './endpointIds.js';
import { createSerial, createVirtualEndpoint, type OnOffListener, type OnOffSource, subscribeAcrossResets, type VirtualDevice } from './virtualDevice.js';

/** The commands that change the brightness of a dimmer. Those with `WithOnOff` also turn it on or off, without the commands of a switch. */
const brightnessCommands = [
  'LevelControl.moveToLevel',
  'LevelControl.moveToLevelWithOnOff',
  'LevelControl.move',
  'LevelControl.moveWithOnOff',
  'LevelControl.step',
  'LevelControl.stepWithOnOff',
] as const;

/**
 * Get the serial number of a switch
 *
 * A dimmer has another one than an ordinary switch of the same name, so changing one into the other makes a new device: a
 * Matter app does not expect a device it knows to become another one.
 *
 * @param {string} name The name of the switch.
 * @param {SwitchType} [type] What the switch is.
 * @returns {string} The serial number, such as `VS-0123456789abcdef`.
 */
export function getSwitchSerial(name: string, type: SwitchType = 'switch'): string {
  return createSerial(type === 'dimmer' ? 'VD' : 'VS', name);
}

/**
 * A virtual switch and the timer that turns it off
 *
 * It is an outlet, the on/off device type every Matter app shows, or a dimmable light, which Matter also keeps the
 * brightness of.
 */
export class VirtualSwitch implements VirtualDevice, OnOffSource {
  readonly endpoint: MatterbridgeEndpoint;
  private readonly config: SwitchSettings;
  private readonly listeners: OnOffListener[] = [];
  private offTimer: NodeJS.Timeout | undefined;
  private isDisposed = false;

  /**
   * Create the switch and its endpoint, off until Matter restores its last state
   *
   * @param {SwitchSettings} config The switch.
   * @param {number} vendorId The vendor id of the bridge.
   * @param {EndpointIds} ids Gives the endpoint its id.
   * @param {() => boolean} isPaused Tells whether the switch is paused at the moment: nothing turns it on or off then, except a time that was running.
   */
  constructor(config: SwitchSettings, vendorId: number, ids: EndpointIds, isPaused: () => boolean) {
    this.config = config;
    const isDimmer = config.type === 'dimmer';
    this.endpoint = createVirtualEndpoint(isDimmer ? dimmableLight : onOffPlugInUnit, {
      name: config.name,
      serial: getSwitchSerial(config.name, config.type),
      productName: isDimmer ? 'Virtual Dimmer' : 'Virtual Switch',
      vendorId,
      ids,
    })
      // With the Lighting feature, which an outlet and a light must have.
      .createDefaultOnOffClusterServer(false);
    // At full brightness, until an app sets another one.
    if (isDimmer) this.endpoint.createDefaultLevelControlClusterServer();
    this.endpoint.addRequiredClusters();
    // Every command that turns a switch on or off calls `on` or `off` first, and is undone when that throws. The app is
    // told, since one that heard nothing went wrong could show the switch as it asked for. `onWithTimedOff` is refused
    // before it starts its timer, which would not be undone.
    for (const command of ['OnOff.on', 'OnOff.off', 'OnOff.onWithTimedOff'] as const) {
      this.endpoint.addCommandHandler(command, () => {
        if (!isPaused() || (command === 'OnOff.off' && this.isTimeUp())) return;
        this.endpoint.log.info(`Not turned ${command === 'OnOff.off' ? 'off' : 'on'}: the switch is paused`);
        throw new StatusResponseError('The switch is paused', Status.InvalidInState);
      });
    }
    for (const command of isDimmer ? brightnessCommands : []) {
      this.endpoint.addCommandHandler(command, () => {
        if (!isPaused()) return;
        this.endpoint.log.info('Brightness not changed: the switch is paused');
        throw new StatusResponseError('The switch is paused', Status.InvalidInState);
      });
    }
    // The attribute, not the commands: it also changes with a toggle, a scene or a write of the plugin itself.
    subscribeAcrossResets(this.endpoint, () => {
      // A reset turned the switch off, with nobody to hear it.
      this.stopTimer();
      this.endpoint.subscribeAttribute(OnOff, 'onOff', (isOn: boolean) => this.handleChange(isOn));
    });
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
   * Stop the timer for good: Matter still takes commands until it stops, and they start no other one
   *
   * @returns {void}
   */
  dispose(): void {
    this.isDisposed = true;
    this.stopTimer();
  }

  private stopTimer(): void {
    clearTimeout(this.offTimer);
    this.offTimer = undefined;
  }

  private isOn(): boolean {
    return this.endpoint.getAttribute(OnOff, 'onOff') === true;
  }

  /**
   * Tell whether the time an app turned the switch on for is up: matter.js then turns it off with the command
   *
   * @returns {boolean} True in the last tenth of a second of that time.
   */
  private isTimeUp(): boolean {
    return this.endpoint.getAttribute(OnOff, 'onTime') === 1;
  }

  private handleChange(isOn: boolean): void {
    if (this.isDisposed) return;
    this.endpoint.log.info(`Turned ${isOn ? 'on' : 'off'}`);
    this.stopTimer();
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
      // An app can turn a switch on for a time of its own, which would go on and cut the next press short.
      await this.endpoint.setCluster(OnOff, { onOff: false, onTime: 0 });
    } catch (error) {
      this.endpoint.log.error(`Could not turn itself off: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
