/**
 * @file vitest/devices/endpointIds.test.ts
 * @description This file contains the tests for the endpoint ids of the virtual devices.
 * @author Calvin Che
 */

import { EndpointIds } from '../../src/devices/endpointIds.js';

/**
 * Build devices as one start of Matterbridge does
 *
 * @param {unknown} stored What the start before stored.
 * @param {string[]} serials The serial numbers of the devices.
 * @returns {{ ids: string[]; stored: unknown }} The endpoint ids, and what to store.
 */
function build(stored: unknown, serials: string[]): { ids: string[]; stored: unknown } {
  const endpointIds = new EndpointIds(stored);
  return { ids: serials.map((serial) => endpointIds.resolve(serial)), stored: endpointIds.toStore() };
}

describe('EndpointIds', () => {
  test('should keep the id of a device that stays, and count one each time it comes back', () => {
    const first = build(undefined, ['A', 'B']);
    expect(first.ids).toEqual(['A', 'B']);
    // B is taken away, and C is new.
    const second = build(first.stored, ['A', 'C']);
    expect(second.ids).toEqual(['A', 'C']);
    const third = build(second.stored, ['A', 'B', 'C']);
    expect(third.ids).toEqual(['A', 'B-1', 'C']);
    const fourth = build(third.stored, ['B']);
    expect(fourth.ids).toEqual(['B-1']);
    const fifth = build(build(fourth.stored, []).stored, ['A', 'B']);
    expect(fifth.ids).toEqual(['A-1', 'B-2']);
  });

  test.each([null, 'A', { built: 'A', generations: {} }, { built: [1], generations: {} }, { built: ['A'] }, { built: ['A'], generations: { A: -1 } }])(
    'should start over when the stored ids are not valid: %j',
    (stored) => {
      expect(build(stored, ['A']).ids).toEqual(['A']);
    },
  );
});
