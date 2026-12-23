/**
 * @file src/module.ts
 * @description This file contains the Matterbridge platform for virtual devices.
 * @author Calvin Che
 * @contributor Luca Liguori
 * @created 2026-12-23
 * @version 1.0.0
 * @license Apache-2.0
 *
 * Copyright 2026 Calvin Che.
 * Copyright 2025, 2026, 2027 Luca Liguori, for the platform scaffolding from the Matterbridge plugin template.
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

import { MatterbridgeDynamicPlatform, type PlatformMatterbridge } from 'matterbridge';
import type { AnsiLogger, LogLevel } from 'matterbridge/logger';

import { type DeviceConfigs, parseDeviceConfigs, type VirtualDevicesPlatformConfig } from './config.js';
import { createDevices } from './devices/createDevices.js';
import { EndpointIds } from './devices/endpointIds.js';
import type { VirtualDevice } from './devices/virtualDevice.js';

/** The key the endpoint ids of the devices are stored under. */
const endpointIdsKey = 'endpointIds';

/** The oldest version of Matterbridge the plugin works with. */
const requiredMatterbridgeVersion = '3.10.10';

export type { VirtualDevicesPlatformConfig } from './config.js';

/**
 * This is the standard interface for Matterbridge plugins.
 * Each plugin should export a default function that follows this signature.
 *
 * @param {PlatformMatterbridge} matterbridge - An instance of MatterBridge.
 * @param {AnsiLogger} log - An instance of AnsiLogger. This is used for logging messages in a format that can be displayed with ANSI color codes and in the frontend.
 * @param {VirtualDevicesPlatformConfig} config - The platform configuration.
 * @returns {VirtualDevicesPlatform} - An instance of the MatterbridgeAccessory or MatterbridgeDynamicPlatform class. This is the main interface for interacting with the Matterbridge system.
 */
export default function initializePlugin(matterbridge: PlatformMatterbridge, log: AnsiLogger, config: VirtualDevicesPlatformConfig): VirtualDevicesPlatform {
  return new VirtualDevicesPlatform(matterbridge, log, config);
}

/** The platform: it creates a Matter device for each virtual device of the configuration. */
export class VirtualDevicesPlatform extends MatterbridgeDynamicPlatform {
  private readonly deviceConfigs: DeviceConfigs;
  private devices: VirtualDevice[] = [];

  constructor(matterbridge: PlatformMatterbridge, log: AnsiLogger, config: VirtualDevicesPlatformConfig) {
    // Always call super(matterbridge, log, config)
    super(matterbridge, log, config);

    // Verify that Matterbridge is the correct version
    if (typeof this.verifyMatterbridgeVersion !== 'function' || !this.verifyMatterbridgeVersion(requiredMatterbridgeVersion)) {
      throw new Error(
        `This plugin requires Matterbridge version >= "${requiredMatterbridgeVersion}". Please update Matterbridge from ${this.matterbridge.matterbridgeVersion} to the latest version in the frontend.`,
      );
    }

    this.log.info(`Initializing platform ${this.config.name}...`);
    this.deviceConfigs = parseDeviceConfigs(config, (message) => this.log.warn(message));
    this.log.info(`Platform ${this.config.name} initialized successfully`);
  }

  override async onStart(reason?: string): Promise<void> {
    this.log.info(`Starting platform ${this.config.name} with reason: ${reason ?? 'no reason provided'}...`);

    await this.ready;

    const ids = new EndpointIds(await this.context?.get(endpointIdsKey));
    this.devices = createDevices(this.deviceConfigs, this.matterbridge.aggregatorVendorId, ids);
    await this.context?.set(endpointIdsKey, ids.toStore());
    if (this.devices.length === 0) this.log.warn('No virtual devices to create: add one in the plugin configuration');
    for (const device of this.devices) await this.registerDevice(device.endpoint);
    // Before Matter is running: it does not store what a sensor detects, and Matterbridge calls onConfigure half a minute
    // later. Until then the sensor of a switch that is on would detect nothing, and trip again at every restart.
    for (const device of this.devices) await device.configure?.();

    this.log.info(`Platform ${this.config.name} started successfully`);
  }

  override async onConfigure(): Promise<void> {
    // Always call super.onConfigure()
    await super.onConfigure();

    this.log.info(`Configuring platform ${this.config.name}...`);
    for (const device of this.devices) await device.configure?.();
    this.log.info(`Platform ${this.config.name} configured successfully`);
  }

  // oxlint-disable-next-line typescript/require-await
  override async onChangeLoggerLevel(logLevel: LogLevel): Promise<void> {
    this.log.info(`onChangeLoggerLevel called with: ${logLevel}`);
    for (const device of this.getDevices()) device.log.logLevel = logLevel;
  }

  override async onShutdown(reason?: string): Promise<void> {
    // Always call super.onShutdown(reason)
    await super.onShutdown(reason);

    this.log.info(`Shutting down platform ${this.config.name} with reason: ${reason ?? 'no reason provided'}...`);

    for (const device of this.devices) device.dispose?.();
    this.devices = [];
    if (this.config.unregisterOnShutdown) await this.unregisterAllDevices();

    this.log.info(`Platform ${this.config.name} shut down successfully`);
  }
}
