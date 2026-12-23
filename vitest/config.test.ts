/**
 * @file vitest/config.test.ts
 * @description This file contains the tests for the configuration of the virtual devices.
 * @author Calvin Che
 */

import { assignIds, parseDeviceConfigs, readStoredSwitches } from '../src/config.js';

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
    expect(parseDeviceConfigs({ switches: [{ name: ' Doorbell ' }] }, warn).switches).toEqual([
      { id: 'Doorbell', name: 'Doorbell', autoOff: true, autoOffAfterInSeconds: 1, sensor: 'none' },
    ]);
    expect(warn).not.toHaveBeenCalled();
  });

  test('should keep valid settings', () => {
    const switches = [
      { id: 'Gate', name: 'Gate', autoOff: true, autoOffAfterInSeconds: 2.5, sensor: 'motion' },
      { id: 'Holiday Mode', name: 'Guest Mode', autoOff: false, autoOffAfterInSeconds: 1, sensor: 'contact' },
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
    expect(parseDeviceConfigs({ switches }, warn).switches).toEqual([{ id: 'Gate', name: 'Gate', autoOff: false, autoOffAfterInSeconds: 1, sensor: 'none' }]);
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

describe('the id of a switch', () => {
  const settings = { autoOff: true, autoOffAfterInSeconds: 1, sensor: 'none' as const };

  test('should leave out a switch that would be taken for another one', () => {
    const warn = vi.fn();
    // Gate was renamed to Door, and a new Gate was added by hand.
    const switches = [{ name: 'Gate' }, { id: 'Gate', name: 'Door' }, { id: 'Gate', name: 'Copy' }, { id: '', name: 'Lamp' }];
    expect(parseDeviceConfigs({ switches }, warn).switches.map(({ id, name }) => [id, name])).toEqual([
      ['Gate', 'Door'],
      ['Lamp', 'Lamp'],
    ]);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('The switch "Gate" has the id of another switch, or a name another switch had before'));
  });

  test('should read every stored switch, with those the plugin leaves out', () => {
    const switches = [{ name: 'Gate' }, { id: 'Gate', name: 'Door' }, null, { name: 'Lamp', autoOff: 'no', autoOffAfterInSeconds: 0, sensor: 'smoke' }];
    expect(readStoredSwitches(switches)).toEqual([
      { ...settings, name: 'Gate' },
      { ...settings, id: 'Gate', name: 'Door' },
      { ...settings, name: '' },
      { ...settings, id: 'Lamp', name: 'Lamp', autoOffAfterInSeconds: 0.1 },
    ]);
    expect(readStoredSwitches('none')).toEqual([]);
    expect(readStoredSwitches([{ name: 'Lamp', autoOffAfterInSeconds: 'x' }])[0].autoOffAfterInSeconds).toBe(1);
  });

  test('should keep a stored id, and give a new switch its name or a UUID', () => {
    const switches = [
      { ...settings, name: 'Gate' },
      { ...settings, id: 'Gate', name: 'Door' },
      { ...settings, id: 'Gate', name: 'Copy' },
      { ...settings, id: 'Unknown', name: 'Lamp' },
    ];
    const uuid = expect.stringMatching(/^[0-9a-f-]{36}$/) as string;
    expect(assignIds(switches, new Set(['Gate'])).map(({ id }) => id)).toEqual([uuid, 'Gate', 'Copy', 'Lamp']);
  });
});
