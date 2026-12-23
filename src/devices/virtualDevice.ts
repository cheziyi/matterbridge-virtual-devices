/**
 * @file src/devices/virtualDevice.ts
 * @description This file contains what every virtual device has: its Matter endpoint, its identity and its life cycle.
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

import { bridgedNode, type DeviceTypeDefinition, MatterbridgeEndpoint, powerSource } from 'matterbridge';
import { BridgedDeviceBasicInformation } from 'matterbridge/matter/clusters';

import type { EndpointIds } from './endpointIds.js';

/** A virtual device, of any kind. */
export interface VirtualDevice {
  /** The Matter endpoint to register. */
  readonly endpoint: MatterbridgeEndpoint;
  /** Brings the state Matter restored in line with the configuration. Called twice at a start: once every device is registered, and once Matter is running. Left out by a device with nothing to do then. */
  configure?(): Promise<void>;
  /** Stops the timers. Left out by a device without any. */
  dispose?(): void;
}

/** Hears whether a device is on. */
export type OnOffListener = (isOn: boolean) => void | Promise<void>;

/** A device that is on or off, which another device can follow without knowing what it is. */
export interface OnOffSource {
  /**
   * Hear whether the device is on: at each change, and once when it is configured
   *
   * @param {OnOffListener} listener Called with true when the device is on. It handles its own errors.
   */
  onChange(listener: OnOffListener): void;
}

/** What tells a virtual device apart in Matter, and its name. A device with another stable name, serial number or product name is a new one. */
export interface DeviceIdentity {
  /** The name of the device in the Matter apps. */
  name: string;
  /** The first name of the device, which never changes: Matterbridge makes the unique id of the device from it. */
  stableName: string;
  /** The serial number. */
  serial: string;
  /** What the device is, such as `Virtual Switch`: at most 32 bytes. */
  productName: string;
  /** The vendor id of the bridge. */
  vendorId: number;
  /** Gives the endpoint its id. */
  ids: EndpointIds;
}

/**
 * Subscribe to an endpoint, and again whenever it comes back from a factory reset
 *
 * Matter resets the node to factory defaults when its last fabric leaves, such as when the bridge is removed from the
 * last app it was in. The reset drops what was subscribed on each endpoint and puts its attributes back to their
 * defaults: without this, a device would do nothing in the next app until Matterbridge is restarted.
 *
 * @param {MatterbridgeEndpoint} endpoint The endpoint.
 * @param {() => void} subscribe Subscribes to it, now and after each reset.
 * @returns {void}
 */
export function subscribeAcrossResets(endpoint: MatterbridgeEndpoint, subscribe: () => void): void {
  subscribe();
  let wasReset = false;
  endpoint.lifecycle.reset.on(() => {
    wasReset = true;
  });
  endpoint.lifecycle.ready.on(() => {
    if (!wasReset) return;
    wasReset = false;
    subscribe();
  });
}

/**
 * Create a serial number from the id of a device
 *
 * It stays the same between restarts and whatever the order of the devices. It is a hash because Matterbridge takes the
 * spaces and the dots out of an endpoint id, which would make `Lamp 1` and `Lamp1` one.
 *
 * @param {string} prefix What tells the kind of device apart, such as `VS`.
 * @param {string} id The id of the device: its first name, or a UUID.
 * @returns {string} The serial number, such as `VS-0123456789abcdef`.
 */
export function createSerial(prefix: string, id: string): string {
  return `${prefix}-${createHash('sha256').update(id).digest('hex').slice(0, 16)}`;
}

/**
 * Create the endpoint of a virtual device, with what every one has and without the clusters of its device type
 *
 * @param {DeviceTypeDefinition} deviceType What the device is in Matter.
 * @param {DeviceIdentity} identity What tells the device apart.
 * @returns {MatterbridgeEndpoint} The endpoint. Call `addRequiredClusters` once its own clusters are added.
 */
export function createVirtualEndpoint(deviceType: DeviceTypeDefinition, identity: DeviceIdentity): MatterbridgeEndpoint {
  const { name, stableName, serial, productName, vendorId, ids } = identity;
  const endpoint = new MatterbridgeEndpoint([deviceType, bridgedNode, powerSource], { id: ids.resolve(serial) })
    .createDefaultIdentifyClusterServer()
    .createDefaultBridgedDeviceBasicInformationClusterServer(stableName, serial, vendorId, 'Matterbridge', productName)
    .createDefaultPowerSourceWiredClusterServer();
  // The unique id is made by now: from here on the device has the name the user gave it.
  endpoint.deviceName = name;
  endpoint.log.logName = name;
  // oxlint-disable-next-line typescript/no-non-null-assertion -- the bridged device basic information was just created
  endpoint.getClusterServerOptions(BridgedDeviceBasicInformation)!.nodeLabel = name;
  return endpoint;
}
