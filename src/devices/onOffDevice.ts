/**
 * @file src/devices/onOffDevice.ts
 * @description This file contains what the switch and the dimmer share: how a pause holds them as they are.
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

import type { MatterbridgeEndpoint } from 'matterbridge';
import { OnOff } from 'matterbridge/matter/clusters';
import { Status, StatusResponseError } from 'matterbridge/matter/types';

/**
 * Refuse a command: the app is told, since one that heard nothing went wrong could show the device as it asked for
 *
 * @param {MatterbridgeEndpoint} endpoint The endpoint of the device.
 * @param {'switch' | 'dimmer'} kind What the device is, in words.
 * @param {string} outcome What did not happen, for the log.
 * @returns {never} It always throws, which undoes the command.
 */
export function refuse(endpoint: MatterbridgeEndpoint, kind: 'switch' | 'dimmer', outcome: string): never {
  endpoint.log.info(`${outcome}: the ${kind} is paused`);
  throw new StatusResponseError(`The ${kind} is paused`, Status.InvalidInState);
}

/**
 * Keep a device on or off, as it is, for as long as it is paused
 *
 * Every command that turns a device on or off calls `on` or `off` first, and is undone when that throws.
 * `onWithTimedOff` is refused before it starts its timer, which would not be undone.
 *
 * Edge cases:
 *  - the time an app turned the device on for is up -> it turns off, though it is paused
 *
 * @param {MatterbridgeEndpoint} endpoint The endpoint of the device.
 * @param {'switch' | 'dimmer'} kind What the device is, in words.
 * @param {() => boolean} isPaused Tells whether the device is paused at the moment.
 * @returns {void}
 */
export function refuseOnOffWhilePaused(endpoint: MatterbridgeEndpoint, kind: 'switch' | 'dimmer', isPaused: () => boolean): void {
  // matter.js turns the device off with the command, in the last tenth of a second of that time.
  const isTimeUp = (): boolean => endpoint.getAttribute(OnOff, 'onTime') === 1;
  for (const command of ['OnOff.on', 'OnOff.off', 'OnOff.onWithTimedOff'] as const) {
    endpoint.addCommandHandler(command, () => {
      if (!isPaused() || (command === 'OnOff.off' && isTimeUp())) return;
      refuse(endpoint, kind, `Not turned ${command === 'OnOff.off' ? 'off' : 'on'}`);
    });
  }
}
