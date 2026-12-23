/**
 * @file vitest/config.test.ts
 * @description This file contains the tests for the configuration of the virtual devices.
 * @author Calvin Che
 */

import { parseDeviceConfigs, readStoredSwitches } from '../src/config.js';

describe('parseDeviceConfigs', () => {
  const warn = vi.fn<(message: string) => void>();

  beforeEach(() => {
    warn.mockClear();
  });

  test('should return no switches when the list is left out or is not a list', () => {
    expect(parseDeviceConfigs({ switches: undefined }, warn).switches).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
    expect(parseDeviceConfigs({ switches: 'Doorbell' }, warn).switches).toEqual([]);
    expect(warn).toHaveBeenCalledWith('The switches in the configuration are not a list: no switch is created');
  });

  test('should make a switch momentary for 1 second when only its name is given', () => {
    expect(parseDeviceConfigs({ switches: [{ name: ' Doorbell ' }] }, warn).switches).toEqual([{ name: 'Doorbell', autoOff: true, autoOffAfterInSeconds: 1, sensor: 'none' }]);
    expect(warn).not.toHaveBeenCalled();
  });

  test('should keep valid settings', () => {
    const switches = [
      { name: 'Gate', autoOff: true, autoOffAfterInSeconds: 2.5, sensor: 'motion' },
      { name: 'Guest Mode', autoOff: false, autoOffAfterInSeconds: 1, sensor: 'contact' },
    ];
    expect(parseDeviceConfigs({ switches }, warn).switches).toEqual(switches);
    expect(warn).not.toHaveBeenCalled();
  });

  test('should have a switch turn itself off, with a warning, when the setting is not true or false', () => {
    expect(parseDeviceConfigs({ switches: [{ name: 'Gate', autoOff: 'false' }] }, warn).switches[0].autoOff).toBe(true);
    expect(warn).toHaveBeenCalledWith('The auto off setting of the switch "Gate" is not true or false: the switch turns itself off');
  });

  test('should replace an auto off time that is not valid', () => {
    const switches = [
      { name: 'Text', autoOffAfterInSeconds: '5' },
      { name: 'Short', autoOffAfterInSeconds: 0 },
      { name: 'Long', autoOffAfterInSeconds: 1e9 },
    ];
    expect(parseDeviceConfigs({ switches }, warn).switches.map((config) => config.autoOffAfterInSeconds)).toEqual([1, 0.1, 86_400]);
    expect(warn).toHaveBeenCalledTimes(3);
  });

  test('should leave out a switch with no name, a long name or a name used before', () => {
    // 11 characters of 3 bytes each: 33 bytes.
    const switches = [null, { name: '  ' }, { name: '開'.repeat(11) }, { name: 'Gate', autoOff: false }, { name: 'Gate' }];
    expect(parseDeviceConfigs({ switches }, warn).switches).toEqual([{ name: 'Gate', autoOff: false, autoOffAfterInSeconds: 1, sensor: 'none' }]);
    expect(warn).toHaveBeenCalledWith('The switch at position 1 in the configuration has no name: it is left out');
    expect(warn).toHaveBeenCalledWith('The switch at position 2 in the configuration has no name: it is left out');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('longer than the 32 bytes'));
    expect(warn).toHaveBeenCalledWith('More than one device is named "Gate": only the first one is created');
  });

  test('should leave out a sensor that is not known or whose name is taken', () => {
    const switches = [{ name: 'Gate', sensor: 'smoke' }, { name: 'Door', sensor: 'motion' }, { name: 'Door Sensor' }];
    expect(parseDeviceConfigs({ switches }, warn).switches.map((config) => config.sensor)).toEqual(['none', 'none', 'none']);
    expect(warn).toHaveBeenCalledWith('The sensor of the switch "Gate" is not one of none, motion, contact: it gets none');
    expect(warn).toHaveBeenCalledWith('The sensor of the switch "Door" would be named "Door Sensor", as another device is: it is left out');
  });
});

describe('readStoredSwitches', () => {
  test('should read every stored switch, with those the plugin leaves out', () => {
    const settings = { autoOff: true, autoOffAfterInSeconds: 1, sensor: 'none' };
    const switches = [{ name: 'Gate' }, { name: 'Gate' }, null, { name: 'Lamp', autoOff: 'no', autoOffAfterInSeconds: 0, sensor: 'smoke' }];
    expect(readStoredSwitches(switches)).toEqual([
      { ...settings, name: 'Gate' },
      { ...settings, name: 'Gate' },
      { ...settings, name: '' },
      { ...settings, name: 'Lamp', autoOffAfterInSeconds: 0.1 },
    ]);
    expect(readStoredSwitches('none')).toEqual([]);
    expect(readStoredSwitches([{ name: 'Lamp', autoOffAfterInSeconds: 'x' }])[0].autoOffAfterInSeconds).toBe(1);
  });
});
