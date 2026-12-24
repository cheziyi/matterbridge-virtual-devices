/**
 * @file src/devices/virtualDimmer.ts
 * @description This file contains the virtual dimmer: a light with a brightness and nothing behind it.
 * @author Calvin Che
 * @created 2026-12-24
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

import { dimmableLight, type MatterbridgeEndpoint } from 'matterbridge';
import { OnOff } from 'matterbridge/matter/clusters';

import type { DimmerSettings } from '../switchRules.js';
import type { EndpointIds } from './endpointIds.js';
import { refuse, refuseOnOffWhilePaused } from './onOffDevice.js';
import { createSerial, createVirtualEndpoint, subscribeAcrossResets, type VirtualDevice } from './virtualDevice.js';

/** The commands that change the brightness. Those with `WithOnOff` also turn the dimmer on or off, without the commands for that. */
const brightnessCommands = [
  'LevelControl.moveToLevel',
  'LevelControl.moveToLevelWithOnOff',
  'LevelControl.move',
  'LevelControl.moveWithOnOff',
  'LevelControl.step',
  'LevelControl.stepWithOnOff',
] as const;

/** A virtual dimmer: a dimmable light, which Matter keeps the brightness of. */
export class VirtualDimmer implements VirtualDevice {
  readonly endpoint: MatterbridgeEndpoint;

  /**
   * Create the dimmer and its endpoint, off and at full brightness until Matter restores its last state
   *
   * @param {DimmerSettings} config The dimmer.
   * @param {number} vendorId The vendor id of the bridge.
   * @param {EndpointIds} ids Gives the endpoint its id.
   * @param {() => boolean} isPaused Tells whether the dimmer is paused at the moment: nothing turns it on or off or dims it then, except a time that was running.
   */
  constructor(config: DimmerSettings, vendorId: number, ids: EndpointIds, isPaused: () => boolean) {
    this.endpoint = createVirtualEndpoint(dimmableLight, {
      name: config.name,
      serial: createSerial('VD', config.name),
      productName: 'Virtual Dimmer',
      vendorId,
      ids,
    })
      // With the Lighting feature, which a light must have.
      .createDefaultOnOffClusterServer(false)
      .createDefaultLevelControlClusterServer()
      .addRequiredClusters();
    refuseOnOffWhilePaused(this.endpoint, 'dimmer', isPaused);
    for (const command of brightnessCommands) {
      this.endpoint.addCommandHandler(command, () => {
        if (isPaused()) refuse(this.endpoint, 'dimmer', 'Brightness not changed');
      });
    }
    subscribeAcrossResets(this.endpoint, () => {
      this.endpoint.subscribeAttribute(OnOff, 'onOff', (isOn: boolean) => this.endpoint.log.info(`Turned ${isOn ? 'on' : 'off'}`));
    });
  }
}
