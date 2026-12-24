/**
 * @file vitest/devices/factoryReset.test.ts
 * @description This file contains the tests for devices that outlive a factory reset of the Matter node.
 * @author Calvin Che
 */

/**
 * WARNING!!!
 * The tests in this unit are supposed to run sequentially because they depend on the Matter state.
 * The node is reset to factory defaults, so they have a server node of their own.
 */

import { LevelControl, OccupancySensing, OnOff } from 'matterbridge/matter/clusters';
import { addDevice, aggregator, createServerNode, createTestEnvironment, server, setupTest, startServerNode, stopServerNode } from 'matterbridge/test-utils/vitest';

import { createDevices } from '../../src/devices/createDevices.js';
import { EndpointIds } from '../../src/devices/endpointIds.js';
import type { VirtualDevice } from '../../src/devices/virtualDevice.js';

await setupTest('VirtualFactoryReset', false);

describe('virtual devices when the Matter node is reset to factory defaults', () => {
  let sensor: VirtualDevice;
  let virtualSwitch: VirtualDevice;
  let dimmer: VirtualDevice;

  /**
   * Tell whether the switch is on
   *
   * @returns {unknown} The on/off attribute.
   */
  function isOn(): unknown {
    return virtualSwitch.endpoint.getAttribute(OnOff, 'onOff');
  }

  /**
   * Tell whether the sensor detects motion
   *
   * @returns {boolean | undefined} The occupancy.
   */
  function isDetected(): boolean | undefined {
    return sensor.endpoint.getAttribute(OccupancySensing, 'occupancy')?.occupied;
  }

  beforeAll(async () => {
    await createTestEnvironment();
    await createServerNode(6320);
    await startServerNode();
    [sensor, virtualSwitch, dimmer] = createDevices(
      { groups: [], switches: [{ name: 'Doorbell', autoOff: true, autoOffAfterInSeconds: 0.3, sensor: 'motion' }], dimmers: [{ name: 'Evening Level' }] },
      0xfff1,
      new EndpointIds(),
    );
    for (const { endpoint } of [sensor, virtualSwitch, dimmer]) expect(await addDevice(aggregator, endpoint)).toBe(true);
  });

  afterAll(async () => {
    virtualSwitch.dispose?.();
    await stopServerNode();
    vi.restoreAllMocks();
  });

  test.each(['before the reset', 'after a reset', 'after another reset'])('should turn itself off and have its sensor follow it %s', async (when) => {
    if (when !== 'before the reset') {
      await server.erase();
    }
    await vi.waitFor(() => expect(server.lifecycle.isOnline).toBe(true), { timeout: 5000 });
    const info = vi.spyOn(virtualSwitch.endpoint.log, 'info');
    await virtualSwitch.endpoint.invokeBehaviorCommand(OnOff, 'on');
    await vi.waitFor(() => expect(isDetected()).toBe(true));
    await vi.waitFor(() => expect(isOn()).toBe(false), { timeout: 2000 });
    await vi.waitFor(() => expect(isDetected()).toBe(false));
    // Each change is heard once: a reset leaves no subscription behind twice.
    expect(info.mock.calls.filter(([message]) => message === 'Turned on')).toHaveLength(1);
    info.mockRestore();
  });

  test('should put a dimmer back to off and full brightness, and still hear it', async () => {
    await dimmer.endpoint.invokeBehaviorCommand(LevelControl, 'moveToLevelWithOnOff', { level: 60, transitionTime: 0, optionsMask: {}, optionsOverride: {} });
    await server.erase();
    await vi.waitFor(() => expect(server.lifecycle.isOnline).toBe(true), { timeout: 5000 });
    expect([dimmer.endpoint.getAttribute(OnOff, 'onOff'), dimmer.endpoint.getAttribute(LevelControl, 'currentLevel')]).toEqual([false, 254]);
    const info = vi.spyOn(dimmer.endpoint.log, 'info');
    await dimmer.endpoint.invokeBehaviorCommand(OnOff, 'on');
    await vi.waitFor(() => expect(info.mock.calls.filter(([message]) => message === 'Turned on')).toHaveLength(1));
  });
});
