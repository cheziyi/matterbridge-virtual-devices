/**
 * @file vitest/frontend/state.test.ts
 * @description This file contains the tests for what the setup page knows: its rows, their problems and the changes.
 * @author Calvin Che
 */

import {
  countChanges,
  createDimmer,
  createGroup,
  createRow,
  findProblems,
  getNextName,
  getProblemField,
  getShownRows,
  hasChanges,
  isFromOldPlugin,
  showStored,
  toSetup,
  toSwitch,
  view,
} from '../../apps/frontend/src/state.js';
import type { DimmerSettings, GroupSettings, SwitchSettings } from '../../src/switchRules.js';

const gate: SwitchSettings = { name: 'Gate', autoOff: true, autoOffAfterInSeconds: 1, sensor: 'none' };

/**
 * Load switches into the page
 *
 * @param {SwitchSettings[]} switches The stored switches.
 * @param {GroupSettings[]} [groups] The stored groups.
 * @param {DimmerSettings[]} [dimmers] The stored dimmers.
 */
function load(switches: SwitchSettings[], groups: GroupSettings[] = [], dimmers: DimmerSettings[] = []): void {
  showStored({ groups, switches, dimmers, revision: 'now', needsRestart: false });
}

describe('the state of the setup page', () => {
  test('should fix the name of each stored switch, except one that is not valid', () => {
    load([gate, gate, { ...gate, name: '' }, { ...gate, name: 'Door', autoOffAfterInSeconds: 0, sensor: 'motion' }, { ...gate, name: 'Door Sensor' }]);
    expect(view.rows.map(({ name, isNameFixed }) => [name, isNameFixed])).toEqual([
      ['', false],
      ['Door', true],
      ['Door Sensor', true],
      ['Gate', true],
      ['Gate', false],
    ]);
    expect(hasChanges()).toBe(false);
  });

  test('should tell a plugin that does not know dimmers yet', () => {
    expect(isFromOldPlugin({ groups: [], switches: [gate], revision: 'now', needsRestart: false })).toBe(true);
    expect(isFromOldPlugin({ groups: [], switches: [], dimmers: [], revision: 'now', needsRestart: false })).toBe(false);
  });

  test('should find the problem of a name in the row whose name can be corrected', () => {
    load([gate]);
    view.rows.unshift(createRow({ name: 'Gate' }));
    expect([...findProblems()]).toEqual([[view.rows[0].key, 'Another switch or dimmer has this name']]);
  });

  test('should tell which field corrects a problem', () => {
    load([
      { ...gate, sensor: 'motion' },
      { ...gate, name: 'House' },
    ]);
    view.rows[1].seconds = 'x';
    view.rows.push(createRow({ name: 'Gate Sensor' }), createRow());
    const problems = findProblems();
    expect(view.rows.map(({ key }) => problems.get(key)).map((problem) => problem && getProblemField(problem))).toEqual(['sensor', 'seconds', undefined, 'name']);
  });

  test('should count the changes, and not one that was undone', () => {
    load([gate, { ...gate, name: 'House' }, { ...gate, name: 'Lamp' }]);
    view.rows[0].seconds = '2,5';
    view.rows[1].sensor = 'motion';
    view.rows[1].sensor = 'none';
    view.rows.splice(2, 1, createRow({ name: 'Porch' }));
    expect(countChanges()).toEqual({ added: 1, changed: 1, deleted: 1, takesDevicesAway: true });
    expect(toSwitch(view.rows[0])).toEqual({ ...gate, autoOffAfterInSeconds: 2.5 });
  });

  test('should not mind the time of a switch that stays on', () => {
    load([{ ...gate, autoOff: false }]);
    view.rows[0].seconds = ' ';
    expect(findProblems().size).toBe(0);
    expect(hasChanges()).toBe(false);
    expect(toSwitch(view.rows[0])).toEqual({ ...gate, autoOff: false });
    view.rows[0].autoOff = true;
    expect(findProblems().size).toBe(1);
  });

  test('should keep a switch in its group while the group is named, and count changes to both', () => {
    const setup = {
      groups: [{ name: 'Gates', pauseSwitch: false }],
      switches: [
        { ...gate, group: 'Gates' },
        { ...gate, name: 'House' },
      ],
      dimmers: [{ name: 'Evening', group: 'Gates' }, { name: 'Night' }],
    };
    load(setup.switches, setup.groups, setup.dimmers);
    expect(view.groups[0].isNameFixed).toBe(true);
    expect(toSetup()).toEqual(setup);
    const doors = createGroup({ name: 'Gates' });
    view.groups.unshift(doors);
    view.rows[1].group = doors.key;
    expect([...findProblems()]).toEqual([[doors.key, 'Another group has this name']]);
    doors.name = ' Doors ';
    expect(findProblems().size).toBe(0);
    expect(toSetup().switches[1].group).toBe('Doors');
    view.groups[1].pauseSwitch = true;
    expect(countChanges()).toEqual({ added: 1, changed: 2, deleted: 0, takesDevicesAway: false });
    view.rows.push(createRow({ name: 'Doors Paused' }));
    expect([...findProblems().values()].map(getProblemField)).toEqual(['pause']);
  });

  test('should tell when a switch, a sensor or a pause switch leaves Matter, and not when a group without one is deleted', () => {
    load(
      [{ ...gate, sensor: 'motion' }],
      [
        { name: 'Gates', pauseSwitch: true },
        { name: 'Plain', pauseSwitch: false },
      ],
    );
    view.groups.pop();
    expect(countChanges()).toMatchObject({ deleted: 1, takesDevicesAway: false });
    view.groups[0].pauseSwitch = false;
    expect(countChanges().takesDevicesAway).toBe(true);
    view.groups[0].pauseSwitch = true;
    view.rows[0].sensor = 'contact';
    expect(countChanges().takesDevicesAway).toBe(true);
    view.rows[0].sensor = 'motion';
    expect(countChanges().takesDevicesAway).toBe(false);
  });

  test('should count the changes to the dimmers, and tell when one leaves Matter', () => {
    load([], [{ name: 'Lamps', pauseSwitch: false }], [{ name: 'Night' }, { name: 'Evening' }]);
    expect(view.dimmers.map(({ name, isNameFixed }) => [name, isNameFixed])).toEqual([
      ['Evening', true],
      ['Night', true],
    ]);
    view.dimmers[0].group = view.groups[0].key;
    view.dimmers.push(createDimmer({ name: 'Porch' }));
    expect(countChanges()).toEqual({ added: 1, changed: 1, deleted: 0, takesDevicesAway: false });
    view.dimmers.splice(1, 1);
    expect(countChanges()).toEqual({ added: 1, changed: 1, deleted: 1, takesDevicesAway: true });
    expect(toSetup().dimmers).toEqual([{ name: 'Evening', group: 'Lamps' }, { name: 'Porch' }]);
  });

  test('should find a name that a switch and a dimmer have in the one whose name can be corrected', () => {
    load([gate], [], [{ name: 'Evening' }]);
    view.rows.push(createRow({ name: ' Evening ' }));
    view.dimmers.push(createDimmer({ name: 'Gate' }));
    const problem = 'Another switch or dimmer has this name';
    expect([...findProblems()]).toEqual([
      [view.rows[1].key, problem],
      [view.dimmers[1].key, problem],
    ]);
    expect(getNextName('Evening')).toBe('Evening 2');
  });

  test('should sort what is stored by name, and leave what is added where it is', () => {
    const names = ['Lamp 10', 'gate', 'Lamp 2', 'Door'];
    load(
      names.map((name) => ({ ...gate, name })),
      ['Lamps', 'Doors'].map((name) => ({ name, pauseSwitch: false })),
    );
    expect(view.rows.map(({ name }) => name)).toEqual(['Door', 'gate', 'Lamp 2', 'Lamp 10']);
    expect(view.groups.map(({ name }) => name)).toEqual(['Doors', 'Lamps']);
    expect(hasChanges()).toBe(false);
    view.rows.push(createRow({ name: 'Alarm' }));
    expect(getShownRows().at(-1)?.name).toBe('Alarm');
  });

  test('should find rows by a part of the name, and a name that is free', () => {
    load([{ ...gate, name: 'Lamp' }, { ...gate, name: 'Lamp 2' }, gate]);
    view.filter = ' LAMP ';
    expect(getShownRows()).toHaveLength(2);
    view.filter = '';
    expect(getNextName('Lamp')).toBe('Lamp 3');
    expect(getNextName('Gate')).toBe('Gate 2');
  });
});
