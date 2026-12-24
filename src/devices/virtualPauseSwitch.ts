/**
 * @file src/devices/virtualPauseSwitch.ts
 * @description This file contains the switch that pauses a group of virtual switches and dimmers.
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

import { type MatterbridgeEndpoint, onOffPlugInUnit } from 'matterbridge';
import { OnOff } from 'matterbridge/matter/clusters';

import { getPauseSwitchName } from '../switchRules.js';
import type { EndpointIds } from './endpointIds.js';
import { createSerial, createVirtualEndpoint, subscribeAcrossResets, type VirtualDevice } from './virtualDevice.js';

/** The switch that pauses a group: on while the group is paused. It does not know what is in the group: see `createDevices`. */
export class VirtualPauseSwitch implements VirtualDevice {
  readonly endpoint: MatterbridgeEndpoint;

  /**
   * Create the switch and its endpoint, off until Matter restores its last state
   *
   * @param {string} groupName The name of the group.
   * @param {number} vendorId The vendor id of the bridge.
   * @param {EndpointIds} ids Gives the endpoint its id.
   */
  constructor(groupName: string, vendorId: number, ids: EndpointIds) {
    this.endpoint = createVirtualEndpoint(onOffPlugInUnit, {
      name: getPauseSwitchName(groupName),
      serial: `${createSerial('VG', groupName)}-P`,
      productName: 'Virtual Pause Switch',
      vendorId,
      ids,
    })
      // With the Lighting feature, which an outlet must have.
      .createDefaultOnOffClusterServer(false)
      .addRequiredClusters();
    subscribeAcrossResets(this.endpoint, () => {
      this.endpoint.subscribeAttribute(OnOff, 'onOff', (isOn: boolean) => this.endpoint.log.info(isOn ? 'Paused the group' : 'Resumed the group'));
    });
  }

  /**
   * Tell whether the group is paused
   *
   * @returns {boolean} True while the switch is on.
   */
  isPaused(): boolean {
    return this.endpoint.getAttribute(OnOff, 'onOff') === true;
  }
}
