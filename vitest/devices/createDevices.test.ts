/**
 * @file vitest/devices/createDevices.test.ts
 * @description This file contains the tests for the creation of the virtual devices.
 * @author Calvin Che
 */

import type { SwitchConfig } from '../../src/config.js';
import { createDevices } from '../../src/devices/createDevices.js';
import { EndpointIds } from '../../src/devices/endpointIds.js';

const vendorId = 0xfff1;
const doorbell: SwitchConfig = { id: 'Doorbell', name: 'Doorbell', autoOff: true, autoOffAfterInSeconds: 1, sensor: 'none' };

/**
 * Describe the devices created for a switch by what a Matter app knows them by
 *
 * @param {SwitchConfig} config The switch.
 * @returns {unknown[][]} The name, the serial number, the unique id and the product name of each device.
 */
function getIdentities(config: SwitchConfig): unknown[][] {
  return createDevices({ switches: [config] }, vendorId, new EndpointIds()).map(({ endpoint }) => [
    endpoint.deviceName,
    endpoint.serialNumber,
    endpoint.uniqueId,
    endpoint.productName,
  ]);
}

describe('createDevices', () => {
  // These values must never change: with another one, a device already paired is a new device for the Matter apps.
  const switchIdentity = ['Doorbell', 'VS-3a3c26151978089e', 'd7afdf792893ecb04fbb584c94a250e1', 'Virtual Switch'];

  test('should create a switch alone when it has no sensor', () => {
    expect(getIdentities(doorbell)).toEqual([switchIdentity]);
  });

  test('should create the sensor before the switch it follows, and keep their identities', () => {
    expect(getIdentities({ ...doorbell, sensor: 'motion' })).toEqual([
      ['Doorbell Sensor', 'VS-3a3c26151978089e-M', '427e99912a359c4627abb6616f3eec2f', 'Virtual Motion Sensor'],
      switchIdentity,
    ]);
    expect(getIdentities({ ...doorbell, sensor: 'contact' })).toEqual([
      ['Doorbell Sensor', 'VS-3a3c26151978089e-C', 'c724fda7ff99083dac9d5baebb7c08d1', 'Virtual Contact Sensor'],
      switchIdentity,
    ]);
  });

  test('should keep the identities of a switch and its sensor under a new name', () => {
    expect(getIdentities({ ...doorbell, name: 'Front Door', sensor: 'motion' })).toEqual([
      ['Front Door Sensor', 'VS-3a3c26151978089e-M', '427e99912a359c4627abb6616f3eec2f', 'Virtual Motion Sensor'],
      ['Front Door', ...switchIdentity.slice(1)],
    ]);
  });
});
