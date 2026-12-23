/**
 * @file vitest/config.test.ts
 * @description This file contains the tests for the configuration of the virtual devices.
 * @author Calvin Che
 */

import { getSensorName, parseSwitchConfigs } from '../src/config.js';

describe('parseSwitchConfigs', () => {
  const warn = vi.fn<(message: string) => void>();

  beforeEach(() => {
    warn.mockClear();
  });

  test('should return no switches when the list is left out or is not a list', () => {
    expect(parseSwitchConfigs(undefined, warn)).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
    expect(parseSwitchConfigs('Doorbell', warn)).toEqual([]);
    expect(warn).toHaveBeenCalledWith('The switches in the configuration are not a list: no switch is created');
  });

  test('should make a switch momentary for 1 second when only its name is given', () => {
    expect(parseSwitchConfigs([{ name: ' Doorbell ' }], warn)).toEqual([{ name: 'Doorbell', autoOff: true, autoOffAfterInSeconds: 1, sensor: 'none' }]);
    expect(warn).not.toHaveBeenCalled();
  });

  test('should keep valid settings', () => {
    const switches = [
      { name: 'Gate', autoOff: true, autoOffAfterInSeconds: 2.5, sensor: 'motion' },
      { name: 'Guest Mode', autoOff: false, autoOffAfterInSeconds: 1, sensor: 'contact' },
    ];
    expect(parseSwitchConfigs(switches, warn)).toEqual(switches);
    expect(warn).not.toHaveBeenCalled();
  });

  test('should replace an auto off time that is not valid', () => {
    const switches = [
      { name: 'Text', autoOffAfterInSeconds: '5' },
      { name: 'Short', autoOffAfterInSeconds: 0 },
      { name: 'Long', autoOffAfterInSeconds: 1e9 },
    ];
    expect(parseSwitchConfigs(switches, warn).map((config) => config.autoOffAfterInSeconds)).toEqual([1, 0.1, 86_400]);
    expect(warn).toHaveBeenCalledTimes(3);
  });

  test('should leave out a switch with no name, a long name or a name used before', () => {
    // 11 characters of 3 bytes each: 33 bytes.
    const switches = [null, { name: '  ' }, { name: '開'.repeat(11) }, { name: 'Gate', autoOff: false }, { name: 'Gate' }];
    expect(parseSwitchConfigs(switches, warn)).toEqual([{ name: 'Gate', autoOff: false, autoOffAfterInSeconds: 1, sensor: 'none' }]);
    expect(warn).toHaveBeenCalledWith('Switch 1 in the configuration has no name: it is left out');
    expect(warn).toHaveBeenCalledWith('Switch 2 in the configuration has no name: it is left out');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('longer than the 32 bytes'));
    expect(warn).toHaveBeenCalledWith('More than one switch is named "Gate": only the first one is created');
  });

  test('should leave out a sensor that is not known or whose name is taken', () => {
    const switches = [{ name: 'Gate', sensor: 'smoke' }, { name: 'Door', sensor: 'motion' }, { name: 'Door Sensor' }];
    expect(parseSwitchConfigs(switches, warn).map((config) => config.sensor)).toEqual(['none', 'none', 'none']);
    expect(warn).toHaveBeenCalledWith('The sensor of the switch "Gate" is not one of none, motion, contact: it gets none');
    expect(warn).toHaveBeenCalledWith('The sensor of the switch "Door" would be named "Door Sensor", as another device is: it is left out');
  });
});

describe('getSensorName', () => {
  test('should add the suffix, and cut a long name to 32 bytes', () => {
    expect(getSensorName('Doorbell')).toBe('Doorbell Sensor');
    expect(getSensorName('開'.repeat(10))).toBe(`${'開'.repeat(8)} Sensor`);
  });
});
