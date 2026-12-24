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

import { createHash } from 'node:crypto';

import { MatterbridgeDynamicPlatform, type PlatformConfig, type PlatformMatterbridge } from 'matterbridge';
import type { AnsiLogger, LogLevel } from 'matterbridge/logger';

import { parseSetup, readStoredSetup, type VirtualDevicesPlatformConfig } from './config.js';
import { createDevices } from './devices/createDevices.js';
import { EndpointIds } from './devices/endpointIds.js';
import type { VirtualDevice } from './devices/virtualDevice.js';
import { handleSetupRequest, type SetupPlatform, type SetupState } from './setup/setupApi.js';
import type { Setup } from './switchRules.js';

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
export class VirtualDevicesPlatform extends MatterbridgeDynamicPlatform implements SetupPlatform {
  /** The groups, the switches and the dimmers the running devices were created from. */
  private readonly setup: Setup;
  private devices: VirtualDevice[] = [];
  /** The groups, the switches and the dimmers as they are stored, which the setup page changes: see `onConfigChanged`. */
  private stored: { groups: PlatformConfig[string]; switches: PlatformConfig[string]; dimmers: PlatformConfig[string] };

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
    this.setup = parseSetup(config, (message) => this.log.warn(message));
    this.stored = { groups: config.groups, switches: config.switches, dimmers: config.dimmers };
    this.log.info(`Platform ${this.config.name} initialized successfully`);
  }

  override async onStart(reason?: string): Promise<void> {
    this.log.info(`Starting platform ${this.config.name} with reason: ${reason ?? 'no reason provided'}...`);

    await this.ready;

    const ids = new EndpointIds(await this.context?.get(endpointIdsKey));
    this.devices = createDevices(this.setup, this.matterbridge.aggregatorVendorId, ids);
    await this.context?.set(endpointIdsKey, ids.toStore());
    if (this.devices.length === 0) this.log.warn('No virtual devices to create: add a switch or a dimmer in the setup page of the plugin');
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

  /**
   * Take over a configuration Matterbridge stored, with the groups, the switches and the dimmers as they are
   *
   * They are changed in the setup page alone, and the config editor does not list them. The editor still sends back the
   * whole configuration it loaded with its page: saved after the setup page changed them meanwhile, it holds those of
   * before, and they are stored again. A configuration this plugin stored comes back here too.
   *
   * @param {PlatformConfig} config The stored configuration.
   * @returns {Promise<void>} Resolves when they are stored again, or need not be.
   */
  // oxlint-disable-next-line typescript/require-await
  override async onConfigChanged(config: PlatformConfig): Promise<void> {
    const { groups, switches, dimmers } = config;
    if (JSON.stringify({ groups, switches, dimmers }) !== JSON.stringify(this.stored)) this.store(this.stored);
  }

  /**
   * Serve the requests of the setup page to `/plugins/<plugin name>/api/<path>`
   *
   * @param {string} method The HTTP method.
   * @param {string} [path] The path after `api/`.
   * @param {Record<string, unknown>} [_query] The query string parameters, which no request uses.
   * @param {unknown} [body] The parsed JSON body.
   * @returns {Promise<unknown>} The JSON reply, or undefined for a path the plugin does not serve.
   */
  // oxlint-disable-next-line typescript/require-await
  override async onFetch(method: string, path?: string, _query?: Record<string, unknown>, body?: unknown): Promise<unknown> {
    return handleSetupRequest(this, method, path, body);
  }

  /**
   * Describe the stored groups, switches and dimmers for the setup page
   *
   * @returns {SetupState} The groups, the switches and the dimmers, and whether they wait for a restart.
   */
  getSetupState(): SetupState {
    const stored = parseSetup(this.stored, (message) => this.log.debug(message));
    return {
      ...readStoredSetup(this.stored),
      revision: createHash('sha256').update(JSON.stringify(this.stored)).digest('hex'),
      needsRestart: JSON.stringify(stored) !== JSON.stringify(this.setup),
    };
  }

  /**
   * Store the groups, the switches and the dimmers of the setup page, for the next start of Matterbridge
   *
   * The running devices are left alone: Matter apps take a device that goes and comes back meanwhile for a new one.
   *
   * @param {Setup} setup All the groups, the switches and the dimmers, each valid.
   * @returns {void}
   */
  saveSetup({ groups, switches, dimmers }: Setup): void {
    // Without groups or dimmers, the configuration stays as it was before there were any.
    this.store({ groups: groups.length > 0 ? groups : undefined, switches, dimmers: dimmers.length > 0 ? dimmers : undefined });
    const { needsRestart } = this.getSetupState();
    this.log.notice(`Saved ${switches.length} switches and ${dimmers.length} dimmers${needsRestart ? ': restart Matterbridge to apply the changes' : ''}`);
    if (needsRestart) this.wssSendRestartRequired();
  }

  private store(stored: VirtualDevicesPlatform['stored']): void {
    this.stored = stored;
    this.config.switches = stored.switches;
    if (stored.groups === undefined) delete this.config.groups;
    else this.config.groups = stored.groups;
    if (stored.dimmers === undefined) delete this.config.dimmers;
    else this.config.dimmers = stored.dimmers;
    this.saveConfig(this.config);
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
