/**
 * @file vitest/frontend/state.test.ts
 * @description This file contains the tests for what the setup page knows: its rows, their problems and the changes.
 * @author Calvin Che
 */

import { countChanges, createRow, findProblems, getNextName, getProblemField, getShownRows, hasChanges, showStored, toSwitch, view } from '../../apps/frontend/src/state.js';
import type { SwitchSettings } from '../../src/switchRules.js';

const gate: SwitchSettings = { name: 'Gate', autoOff: true, autoOffAfterInSeconds: 1, sensor: 'none' };

/**
 * Load switches into the page
 *
 * @param {SwitchSettings[]} switches The stored switches.
 */
function load(switches: SwitchSettings[]): void {
  showStored({ switches, revision: 'now', needsRestart: false });
}

describe('the state of the setup page', () => {
  test('should fix the name of each stored switch, except one that is not valid', () => {
    load([gate, gate, { ...gate, name: '' }, { ...gate, name: 'Door', autoOffAfterInSeconds: 0, sensor: 'motion' }, { ...gate, name: 'Door Sensor' }]);
    expect(view.rows.map(({ isNameFixed }) => isNameFixed)).toEqual([true, false, false, true, true]);
    expect(hasChanges()).toBe(false);
  });

  test('should find the problem of a name in the row whose name can be corrected', () => {
    load([gate]);
    view.rows.unshift(createRow({ name: 'Gate' }));
    expect([...findProblems()]).toEqual([[view.rows[0].key, 'Another switch has this name']]);
  });

  test('should tell which field corrects a problem', () => {
    load([
      { ...gate, sensor: 'motion' },
      { ...gate, name: 'Door' },
    ]);
    view.rows[1].seconds = 'x';
    view.rows.push(createRow({ name: 'Gate Sensor' }), createRow());
    const problems = findProblems();
    expect(view.rows.map(({ key }) => problems.get(key)).map((problem) => problem && getProblemField(problem))).toEqual(['sensor', 'seconds', undefined, 'name']);
  });

  test('should count the changes, and not one that was undone', () => {
    load([gate, { ...gate, name: 'Door' }, { ...gate, name: 'Lamp' }]);
    view.rows[0].seconds = '2,5';
    view.rows[1].sensor = 'motion';
    view.rows[1].sensor = 'none';
    view.rows.splice(2, 1, createRow({ name: 'Porch' }));
    expect(countChanges()).toEqual({ added: 1, changed: 1, deleted: 1 });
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

  test('should find rows by a part of the name, and a name that is free', () => {
    load([{ ...gate, name: 'Lamp' }, { ...gate, name: 'Lamp 2' }, gate]);
    view.filter = ' LAMP ';
    expect(getShownRows()).toHaveLength(2);
    view.filter = '';
    expect(getNextName('Lamp')).toBe('Lamp 3');
    expect(getNextName('Gate')).toBe('Gate 2');
  });
});
