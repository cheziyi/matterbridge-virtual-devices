/**
 * @file vitest/devices/dimmerAndSensors.test.ts
 * @description This file contains the tests for the dimmer and the sensors that are more than on or off, as Matter runs them.
 * @author Calvin Che
 */

/**
 * WARNING!!!
 * The tests in this unit are supposed to run sequentially because they depend on the Matter state.
 */

import { ScenesManagementServer } from 'matterbridge/matter/behaviors';
import { BooleanState, LevelControl, OnOff, SmokeCoAlarm } from 'matterbridge/matter/clusters';
import { FabricIndex } from 'matterbridge/matter/types';
import { addDevice, aggregator, createServerNode, createTestEnvironment, setupTest, startServerNode, stopServerNode } from 'matterbridge/test-utils/vitest';

import { createDevices } from '../../src/devices/createDevices.js';
import { EndpointIds } from '../../src/devices/endpointIds.js';
import type { VirtualDevice } from '../../src/devices/virtualDevice.js';
import type { SensorType, SwitchSettings } from '../../src/switchRules.js';

await setupTest('VirtualDimmerAndSensors', false);

const { AlarmState, ExpressedState } = SmokeCoAlarm;
const sensors: SensorType[] = ['leak', 'freeze', 'rain', 'smoke', 'carbonMonoxide'];
const options = { optionsMask: {}, optionsOverride: {} };

describe('dimmers and sensors in Matter', () => {
  let devices: VirtualDevice[];

  /**
   * Create the devices and add them to the running node, as a start of Matterbridge does
   *
   * @returns {Promise<void>} Resolves when they are configured.
   */
  async function start(): Promise<void> {
    await createServerNode(6340);
    await startServerNode();
    const settings: Omit<SwitchSettings, 'name'> = { autoOff: false, autoOffAfterInSeconds: 1, sensor: 'none' };
    const switches: SwitchSettings[] = sensors.map((sensor) => ({ ...settings, name: sensor, sensor }));
    devices = createDevices(
      { groups: [{ name: 'Lamps', pauseSwitch: true }], switches, dimmers: [{ name: 'Dimmer', group: 'Lamps' }, { name: 'Night' }] },
      0xfff1,
      new EndpointIds(),
    );
    for (const { endpoint } of devices) expect(await addDevice(aggregator, endpoint)).toBe(true);
    for (const device of devices) await device.configure?.();
  }

  /**
   * Find the endpoint of a device
   *
   * @param {string} name The name of the device.
   * @returns {VirtualDevice['endpoint']} The endpoint.
   */
  function find(name: string): VirtualDevice['endpoint'] {
    const device = devices.find(({ endpoint }) => endpoint.deviceName === name);
    if (device === undefined) throw new Error(`No device is named ${name}`);
    return device.endpoint;
  }

  /**
   * Read the state of a dimmer
   *
   * @param {string} [name] The name of the dimmer.
   * @returns {unknown[]} Whether it is on, and its level.
   */
  function readDimmer(name = 'Dimmer'): unknown[] {
    return [find(name).getAttribute(OnOff, 'onOff'), find(name).getAttribute(LevelControl, 'currentLevel')];
  }

  beforeAll(async () => {
    await createTestEnvironment();
    await start();
  });

  afterAll(async () => {
    await stopServerNode();
    vi.restoreAllMocks();
  });

  test('should start a dimmer off and at full brightness, and keep the brightness while it is off', async () => {
    expect(readDimmer()).toEqual([false, 254]);
    await find('Dimmer').invokeBehaviorCommand(LevelControl, 'moveToLevelWithOnOff', { level: 100, transitionTime: 0, ...options });
    expect(readDimmer()).toEqual([true, 100]);
    await find('Dimmer').invokeBehaviorCommand(LevelControl, 'moveToLevel', { level: 60, transitionTime: 0, ...options });
    await find('Dimmer').invokeBehaviorCommand(OnOff, 'off');
    expect(readDimmer()).toEqual([false, 60]);
    await find('Dimmer').invokeBehaviorCommand(OnOff, 'on');
    expect(readDimmer()).toEqual([true, 60]);
  });

  test('should refuse to dim a paused dimmer, or to turn it off by dimming it', async () => {
    const dimmer = find('Dimmer');
    const refusal = 'The dimmer is paused';
    await find('Lamps Paused').invokeBehaviorCommand(OnOff, 'on');
    await expect(dimmer.invokeBehaviorCommand(OnOff, 'off')).rejects.toThrow(refusal);
    await expect(dimmer.invokeBehaviorCommand(LevelControl, 'moveToLevel', { level: 200, transitionTime: 0, ...options })).rejects.toThrow(refusal);
    await expect(dimmer.invokeBehaviorCommand(LevelControl, 'moveToLevelWithOnOff', { level: 1, transitionTime: 0, ...options })).rejects.toThrow(refusal);
    await expect(dimmer.invokeBehaviorCommand(LevelControl, 'move', { moveMode: LevelControl.MoveMode.Up, rate: null, ...options })).rejects.toThrow(refusal);
    await expect(dimmer.invokeBehaviorCommand(LevelControl, 'moveWithOnOff', { moveMode: LevelControl.MoveMode.Down, rate: null, ...options })).rejects.toThrow(refusal);
    const step = { stepMode: LevelControl.StepMode.Down, stepSize: 50, transitionTime: 0, ...options };
    await expect(dimmer.invokeBehaviorCommand(LevelControl, 'step', step)).rejects.toThrow(refusal);
    await expect(dimmer.invokeBehaviorCommand(LevelControl, 'stepWithOnOff', step)).rejects.toThrow(refusal);
    expect(readDimmer()).toEqual([true, 60]);
    await find('Lamps Paused').invokeBehaviorCommand(OnOff, 'off');
  });

  test('should have a scene set a dimmer, and not a paused one', async () => {
    const fabric = FabricIndex(1);
    const dimmer = find('Dimmer');
    const dim = async (level: number): Promise<unknown> => dimmer.invokeBehaviorCommand(LevelControl, 'moveToLevelWithOnOff', { level, transitionTime: 0, ...options });
    const recall = async (): Promise<void> => {
      await dimmer.act(async (agent) => agent.get(ScenesManagementServer).recallGlobalScene(fabric));
    };
    await dim(200);
    await dimmer.act((agent) => agent.get(ScenesManagementServer).storeGlobalScene(fabric));
    await dim(60);
    await recall();
    expect(readDimmer()).toEqual([true, 200]);
    await dim(60);
    await find('Lamps Paused').invokeBehaviorCommand(OnOff, 'on');
    await recall();
    expect(readDimmer()).toEqual([true, 60]);
    // Off, with a scene that would turn it on.
    await find('Lamps Paused').invokeBehaviorCommand(OnOff, 'off');
    await dimmer.invokeBehaviorCommand(OnOff, 'off');
    await find('Lamps Paused').invokeBehaviorCommand(OnOff, 'on');
    await recall();
    expect(readDimmer()).toEqual([false, 60]);
    await find('Lamps Paused').invokeBehaviorCommand(OnOff, 'off');
    await dimmer.invokeBehaviorCommand(OnOff, 'on');
  });

  test.each(['leak', 'freeze', 'rain'])('should have a %s sensor detect something while its switch is on', async (name) => {
    const isDetected = (): unknown => find(`${name} Sensor`).getAttribute(BooleanState, 'stateValue');
    expect(isDetected()).toBe(false);
    await find(name).invokeBehaviorCommand(OnOff, 'on');
    await vi.waitFor(() => expect(isDetected()).toBe(true));
    await find(name).invokeBehaviorCommand(OnOff, 'off');
    await vi.waitFor(() => expect(isDetected()).toBe(false));
  });

  test.each([
    ['smoke', 'smokeState', 'smokeAlarm', ExpressedState.SmokeAlarm],
    ['carbonMonoxide', 'coState', 'coAlarm', ExpressedState.CoAlarm],
  ] as const)('should have a %s alarm go off while its switch is on, with one event for each change', async (name, attribute, event, expressed) => {
    const alarm = find(`${name} Sensor`);
    const triggerEvent = vi.spyOn(alarm, 'triggerEvent');
    const read = (): unknown[] => [alarm.getAttribute(SmokeCoAlarm, attribute), alarm.getAttribute(SmokeCoAlarm, 'expressedState')];
    expect(read()).toEqual([AlarmState.Normal, ExpressedState.Normal]);
    await find(name).invokeBehaviorCommand(OnOff, 'on');
    await vi.waitFor(() => expect(triggerEvent).toHaveBeenCalledWith(SmokeCoAlarm, event, { alarmSeverityLevel: AlarmState.Critical }));
    expect(read()).toEqual([AlarmState.Critical, expressed]);
    for (const device of devices) await device.configure?.();
    expect(triggerEvent).toHaveBeenCalledTimes(1);
    await find(name).invokeBehaviorCommand(OnOff, 'off');
    await vi.waitFor(() => expect(triggerEvent).toHaveBeenCalledWith(SmokeCoAlarm, 'allClear', undefined));
    expect(await triggerEvent.mock.results[0].value).toBe(true);
    expect(await triggerEvent.mock.results[1].value).toBe(true);
    expect(read()).toEqual([AlarmState.Normal, ExpressedState.Normal]);
  });

  test('should keep the brightness, and an alarm that went off, through a restart', async () => {
    await find('smoke').invokeBehaviorCommand(OnOff, 'on');
    await vi.waitFor(() => expect(find('smoke Sensor').getAttribute(SmokeCoAlarm, 'smokeState')).toBe(AlarmState.Critical));
    await find('Night').invokeBehaviorCommand(LevelControl, 'moveToLevelWithOnOff', { level: 90, transitionTime: 0, ...options });
    await find('Night').invokeBehaviorCommand(OnOff, 'off');
    // A self-test, which goes on when the devices are configured, and which the restart cuts short.
    const readExpressed = (): unknown => find('carbonMonoxide Sensor').getAttribute(SmokeCoAlarm, 'expressedState');
    await find('carbonMonoxide Sensor').invokeBehaviorCommand(SmokeCoAlarm, 'selfTestRequest');
    for (const device of devices) await device.configure?.();
    expect(readExpressed()).toBe(ExpressedState.Testing);
    // Closing the server keeps the storage of its endpoints, as a restart of Matterbridge does.
    await stopServerNode();
    await start();
    expect(readDimmer()).toEqual([true, 60]);
    expect(readDimmer('Night')).toEqual([false, 90]);
    expect(readExpressed()).toBe(ExpressedState.Normal);
    expect(find('smoke Sensor').getAttribute(SmokeCoAlarm, 'smokeState')).toBe(AlarmState.Critical);
    expect(find('smoke Sensor').getAttribute(SmokeCoAlarm, 'expressedState')).toBe(ExpressedState.SmokeAlarm);
  });
});
