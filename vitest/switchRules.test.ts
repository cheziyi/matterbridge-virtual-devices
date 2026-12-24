/**
 * @file vitest/switchRules.test.ts
 * @description This file contains the tests for the rules of a valid switch, dimmer or group.
 * @author Calvin Che
 */

import { findProblems, getPauseSwitchName, getSensorName, type SwitchSettings } from '../src/switchRules.js';

/**
 * Build a switch
 *
 * @param {Partial<SwitchSettings>} [settings] The settings to replace.
 * @returns {SwitchSettings} The switch.
 */
function createSettings(settings: Partial<SwitchSettings> = {}): SwitchSettings {
  return { name: 'Gate', autoOff: true, autoOffAfterInSeconds: 1, sensor: 'none', ...settings };
}

describe('findProblems', () => {
  test('should find nothing wrong with valid switches', () => {
    // The time is not used by a switch that stays on.
    const switches = [createSettings({ sensor: 'motion' }), createSettings({ name: 'Door', autoOff: false, autoOffAfterInSeconds: Number.NaN })];
    expect(findProblems({ groups: [], switches, dimmers: [] }).switches).toEqual([undefined, undefined]);
  });

  test('should tell what is wrong with a name', () => {
    const names = [' ', 'x'.repeat(33), '開'.repeat(11), 'Gate', ' Gate '];
    expect(findProblems({ groups: [], switches: names.map((name) => createSettings({ name })), dimmers: [] }).switches).toEqual([
      'Enter a name',
      'The name is 33 characters long: at most 32 fit',
      'The name is too long: it takes 33 of 32 bytes, as accented letters, emoji and other scripts take 2 to 4 each',
      undefined,
      'Another switch or dimmer has this name',
    ]);
  });

  test('should tell what is wrong with a time', () => {
    const problem = 'Enter a time from 0.1 to 86400 seconds';
    const times = [Number.NaN, 0, 86_401, 0.1];
    const switches = times.map((autoOffAfterInSeconds, index) => createSettings({ name: `Gate ${index}`, autoOffAfterInSeconds }));
    expect(findProblems({ groups: [], switches, dimmers: [] }).switches).toEqual([problem, problem, problem, undefined]);
  });

  test('should refuse a sensor whose name another device has, and leave a sensor of a switch with a problem alone', () => {
    const switches = [createSettings({ sensor: 'motion' }), createSettings({ name: 'Gate Sensor' }), createSettings({ sensor: 'contact' })];
    expect(findProblems({ groups: [], switches, dimmers: [] }).switches).toEqual([
      'Its sensor would be named "Gate Sensor", as another device is',
      undefined,
      'Another switch or dimmer has this name',
    ]);
  });

  test('should tell what is wrong with a group, which can have the name of a switch', () => {
    const groups = ['Gate', 'Gate', '', 'Lamps', 'Lights'].map((name) => ({ name, pauseSwitch: name !== 'Lights' }));
    const switches = [createSettings(), createSettings({ name: 'Lamps Paused' }), createSettings({ name: 'Lights Paused' })];
    expect(findProblems({ groups, switches, dimmers: [] })).toEqual({
      groups: [undefined, 'Another group has this name', 'Enter a name', 'Its pause switch would be named "Lamps Paused", as another device is', undefined],
      switches: [undefined, undefined, undefined],
      dimmers: [],
    });
  });

  test('should tell what is wrong with a dimmer, which cannot have the name of a switch', () => {
    const dimmers = ['Gate', 'Evening', 'Evening', '', 'Door Sensor'].map((name) => ({ name }));
    const switches = [createSettings(), createSettings({ name: 'Door', sensor: 'motion' })];
    expect(findProblems({ groups: [], switches, dimmers })).toEqual({
      groups: [],
      switches: [undefined, 'Its sensor would be named "Door Sensor", as another device is'],
      dimmers: ['Another switch or dimmer has this name', undefined, 'Another switch or dimmer has this name', 'Enter a name', undefined],
    });
  });
});

describe('getSensorName', () => {
  test('should add the suffix, and cut a long name to 32 bytes', () => {
    expect(getSensorName('Doorbell')).toBe('Doorbell Sensor');
    expect(getPauseSwitchName('Doorbells')).toBe('Doorbells Paused');
    expect(getSensorName('開'.repeat(10))).toBe(`${'開'.repeat(8)} Sensor`);
  });
});
