/**
 * @file vitest/config.test.ts
 * @description This file contains the tests for the configuration of the virtual devices.
 * @author Calvin Che
 */

import { parseSetup, readStoredSetup } from '../src/config.js';

describe('parseSetup', () => {
  const warn = vi.fn<(message: string) => void>();

  beforeEach(() => {
    warn.mockClear();
  });

  test('should return no switches when the list is left out or is not a list', () => {
    expect(parseSetup({ switches: undefined }, warn).switches).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
    expect(parseSetup({ switches: 'Doorbell' }, warn).switches).toEqual([]);
    expect(warn).toHaveBeenCalledWith('The switches in the configuration are not a list: no switch is created');
  });

  test('should make a switch momentary for 1 second when only its name is given', () => {
    expect(parseSetup({ switches: [{ name: ' Doorbell ' }] }, warn).switches).toEqual([{ name: 'Doorbell', autoOff: true, autoOffAfterInSeconds: 1, sensor: 'none' }]);
    expect(warn).not.toHaveBeenCalled();
  });

  test('should keep valid settings', () => {
    const switches = [
      { name: 'Gate', autoOff: true, autoOffAfterInSeconds: 2.5, sensor: 'motion' },
      { name: 'Guest Mode', autoOff: false, autoOffAfterInSeconds: 1, sensor: 'carbonMonoxide' },
    ];
    expect(parseSetup({ switches }, warn).switches).toEqual(switches);
    expect(warn).not.toHaveBeenCalled();
  });

  test('should have a switch turn itself off, with a warning, when the setting is not true or false', () => {
    expect(parseSetup({ switches: [{ name: 'Gate', autoOff: 'false' }] }, warn).switches[0].autoOff).toBe(true);
    expect(warn).toHaveBeenCalledWith('The auto off setting of the switch "Gate" is not true or false: the switch turns itself off');
  });

  test('should read the dimmers, which share their names with the switches, and leave out what is not valid', () => {
    const setup = parseSetup(
      {
        groups: [{ name: 'Lamps' }],
        switches: [{ name: 'Gate', sensor: 'motion' }],
        dimmers: [{ name: ' Evening ', group: 'Lamps', level: 5 }, { name: 'Gate' }, null, { name: 'Night', group: 'Garden' }, { name: 'Gate Sensor' }],
      },
      warn,
    );
    expect(setup.dimmers).toEqual([{ name: 'Evening', group: 'Lamps' }, { name: 'Night' }, { name: 'Gate Sensor' }]);
    expect(setup.switches[0].sensor).toBe('none');
    expect(warn).toHaveBeenCalledWith('More than one switch or dimmer is named "Gate": only the first one is used');
    expect(warn).toHaveBeenCalledWith('The dimmer at position 3 in the configuration has no name: it is left out');
    expect(warn).toHaveBeenCalledWith('The group of the dimmer "Night" is not one of the groups: it is in none');
    expect(warn).toHaveBeenCalledWith('The sensor of the switch "Gate" would be named "Gate Sensor", as another device is: it is left out');
    expect(warn).toHaveBeenCalledTimes(4);
    expect(parseSetup({ dimmers: 'Evening' }, warn).dimmers).toEqual([]);
    expect(warn).toHaveBeenCalledWith('The dimmers in the configuration are not a list: no dimmer is created');
  });

  test('should replace an auto off time that is not valid', () => {
    const switches = [
      { name: 'Text', autoOffAfterInSeconds: '5' },
      { name: 'Short', autoOffAfterInSeconds: 0 },
      { name: 'Long', autoOffAfterInSeconds: 1e9 },
    ];
    expect(parseSetup({ switches }, warn).switches.map((config) => config.autoOffAfterInSeconds)).toEqual([1, 0.1, 86_400]);
    expect(warn).toHaveBeenCalledTimes(3);
  });

  test('should leave out a switch with no name, a long name or a name used before', () => {
    // 11 characters of 3 bytes each: 33 bytes.
    const switches = [null, { name: '  ' }, { name: '開'.repeat(11) }, { name: 'Gate', autoOff: false }, { name: 'Gate' }];
    expect(parseSetup({ switches }, warn).switches).toEqual([{ name: 'Gate', autoOff: false, autoOffAfterInSeconds: 1, sensor: 'none' }]);
    expect(warn).toHaveBeenCalledWith('The switch at position 1 in the configuration has no name: it is left out');
    expect(warn).toHaveBeenCalledWith('The switch at position 2 in the configuration has no name: it is left out');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('longer than the 32 bytes'));
    expect(warn).toHaveBeenCalledWith('More than one switch or dimmer is named "Gate": only the first one is used');
  });

  test('should leave out a sensor that is not known or whose name is taken', () => {
    const switches = [{ name: 'Gate', sensor: 'smell' }, { name: 'Door', sensor: 'motion' }, { name: 'Door Sensor' }];
    expect(parseSetup({ switches }, warn).switches.map((config) => config.sensor)).toEqual(['none', 'none', 'none']);
    expect(warn).toHaveBeenCalledWith('The sensor of the switch "Gate" is not one of none, motion, contact, leak, freeze, rain, smoke, carbonMonoxide: it gets none');
    expect(warn).toHaveBeenCalledWith('The sensor of the switch "Door" would be named "Door Sensor", as another device is: it is left out');
  });

  test('should read the groups, and leave out what is not valid', () => {
    const groups = [{ name: ' Doorbells ', pauseSwitch: true }, { name: 'Plain' }, { name: 'Doorbells' }, {}, { name: 'Lamps', pauseSwitch: 'yes' }];
    const switches = [
      { name: 'Gate', group: 'Doorbells' },
      { name: 'Door', group: 'Garden' },
      { name: 'Lamp', group: '' },
    ];
    const setup = parseSetup({ groups, switches }, warn);
    expect(setup.groups).toEqual([
      { name: 'Doorbells', pauseSwitch: true },
      { name: 'Plain', pauseSwitch: false },
      { name: 'Lamps', pauseSwitch: false },
    ]);
    expect(setup.switches.map(({ group }) => group)).toEqual(['Doorbells', undefined, undefined]);
    expect(warn).toHaveBeenCalledWith('More than one group is named "Doorbells": only the first one is used');
    expect(warn).toHaveBeenCalledWith('The group at position 4 in the configuration has no name: it is left out');
    expect(warn).toHaveBeenCalledWith('The pause switch setting of the group "Lamps" is not true or false: the group gets none');
    expect(warn).toHaveBeenCalledWith('The group of the switch "Door" is not one of the groups: it is in none');
    expect(warn).toHaveBeenCalledTimes(5);
    expect(parseSetup({ groups: 'Doorbells' }, warn).groups).toEqual([]);
    expect(warn).toHaveBeenCalledWith('The groups in the configuration are not a list: there is no group');
  });

  test('should leave out a pause switch whose name a switch has', () => {
    const setup = parseSetup({ groups: [{ name: 'Gates', pauseSwitch: true }], switches: [{ name: 'Gates Paused' }] }, warn);
    expect(setup.groups).toEqual([{ name: 'Gates', pauseSwitch: false }]);
    expect(warn).toHaveBeenCalledWith('The pause switch of the group "Gates" would be named "Gates Paused", as another device is: it is left out');
  });
});

describe('readStoredSetup', () => {
  test('should read every stored switch, with those the plugin leaves out', () => {
    const settings = { autoOff: true, autoOffAfterInSeconds: 1, sensor: 'none' };
    const switches = [{ name: 'Gate' }, { name: 'Gate' }, null, { name: 'Lamp', autoOff: 'no', autoOffAfterInSeconds: 0, sensor: 'smell' }];
    expect(readStoredSetup({ switches }).switches).toEqual([
      { ...settings, name: 'Gate' },
      { ...settings, name: 'Gate' },
      { ...settings, name: '' },
      { ...settings, name: 'Lamp', autoOffAfterInSeconds: 0.1 },
    ]);
    expect(readStoredSetup({ dimmers: [{ name: 'Gate' }, {}] }).dimmers).toEqual([{ name: 'Gate' }, { name: '' }]);
    expect(readStoredSetup({ switches: 'none' })).toEqual({ groups: [], switches: [], dimmers: [] });
    expect(readStoredSetup({ switches: [{ name: 'Lamp', autoOffAfterInSeconds: 'x' }] }).switches[0].autoOffAfterInSeconds).toBe(1);
  });
});
