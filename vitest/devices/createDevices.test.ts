/**
 * @file vitest/devices/createDevices.test.ts
 * @description This file contains the tests for the creation of the virtual devices.
 * @author Calvin Che
 */

import { createDevices } from '../../src/devices/createDevices.js';
import { EndpointIds } from '../../src/devices/endpointIds.js';
import type { SensorType, SwitchSettings } from '../../src/switchRules.js';

const vendorId = 0xfff1;
const doorbell: SwitchSettings = { name: 'Doorbell', autoOff: true, autoOffAfterInSeconds: 1, sensor: 'none' };

/**
 * Describe the devices created for a switch by what a Matter app knows them by
 *
 * @param {SwitchSettings} config The switch.
 * @returns {unknown[][]} The name, the serial number, the unique id and the product name of each device.
 */
function getIdentities(config: SwitchSettings): unknown[][] {
  return createDevices({ groups: [], switches: [config], dimmers: [] }, vendorId, new EndpointIds()).map(({ endpoint }) => [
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

  test.each<[SensorType, string, string]>([
    ['leak', 'L', 'Virtual Leak Sensor'],
    ['freeze', 'F', 'Virtual Freeze Sensor'],
    ['rain', 'R', 'Virtual Rain Sensor'],
    ['smoke', 'S', 'Virtual Smoke Alarm'],
    ['carbonMonoxide', 'CO', 'Virtual Carbon Monoxide Alarm'],
  ])('should give a %s sensor a serial number of its own', (sensor, suffix, productName) => {
    const [identity] = getIdentities({ ...doorbell, sensor });
    expect(identity).toEqual(['Doorbell Sensor', `VS-3a3c26151978089e-${suffix}`, expect.any(String), productName]);
  });

  test('should create a dimmer as another device than a switch of its name', () => {
    const [{ endpoint }] = createDevices({ groups: [], switches: [], dimmers: [{ name: 'Doorbell' }] }, vendorId, new EndpointIds());
    expect([endpoint.deviceName, endpoint.serialNumber, endpoint.productName]).toEqual(['Doorbell', 'VD-3a3c26151978089e', 'Virtual Dimmer']);
  });

  test('should create the pause switch of a group before the switches in it, whose identities stay', () => {
    const setup = {
      groups: [
        { name: 'Doorbells', pauseSwitch: true },
        { name: 'Plain', pauseSwitch: false },
      ],
      switches: [{ ...doorbell, group: 'Doorbells' }],
      dimmers: [],
    };
    const devices = createDevices(setup, vendorId, new EndpointIds());
    expect(devices.map(({ endpoint }) => [endpoint.deviceName, endpoint.serialNumber, endpoint.uniqueId, endpoint.productName])).toEqual([
      ['Doorbells Paused', 'VG-f77f6ede7b76d73e-P', 'ec20886f40c5539097e16bb1d394af42', 'Virtual Pause Switch'],
      switchIdentity,
    ]);
  });
});
