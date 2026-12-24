/**
 * @file vitest/module.test.ts
 * @description This file contains the tests for the virtual devices platform.
 * @author Calvin Che
 */

/**
 * WARNING!!!
 * The tests in this unit are supposed to run sequentially because they depend on the Matterbridge/Matter state.
 * Is not possible for timing reasons to create and destroy a Matter node each test to keep isolation.
 */

import type { MatterbridgeEndpoint } from 'matterbridge';
import { LogLevel } from 'matterbridge/logger';
import { BooleanState, BridgedDeviceBasicInformation, OccupancySensing, OnOff } from 'matterbridge/matter/clusters';
import { addMatterbridge, createServerNode, createTestEnvironment, getMatterbridge, log, setupTest, startServerNode, stopServerNode } from 'matterbridge/test-utils/vitest';

import { getSwitchSerial } from '../src/devices/virtualSwitch.js';
import initializePlugin, { VirtualDevicesPlatform, type VirtualDevicesPlatformConfig } from '../src/module.js';
import type { SetupState } from '../src/setup/setupApi.js';
import type { SwitchSettings } from '../src/switchRules.js';

const pluginName = 'matterbridge-virtual-devices';
const autoOffAfterInSeconds = 0.3;

/**
 * Build the platform configuration
 *
 * @param {Partial<VirtualDevicesPlatformConfig>} overrides The fields to replace.
 * @returns {VirtualDevicesPlatformConfig} The configuration.
 */
function createConfig(overrides: Partial<VirtualDevicesPlatformConfig> = {}): VirtualDevicesPlatformConfig {
  return { name: pluginName, type: 'DynamicPlatform', version: '0.1.0', debug: false, unregisterOnShutdown: false, ...overrides };
}

await setupTest('VirtualDevicesPlatform', false);

describe('VirtualDevicesPlatform', () => {
  const matterbridge = { ...getMatterbridge(), bridgeMode: 'bridge' as const };
  let platform: VirtualDevicesPlatform;

  /**
   * Find the endpoint of a switch
   *
   * @param {string} name The name of the switch.
   * @returns {MatterbridgeEndpoint} The endpoint.
   */
  function getSwitch(name: string): MatterbridgeEndpoint {
    const endpoint = platform.getDevices().find((device) => device.deviceName === name);
    if (endpoint === undefined) throw new Error(`No switch is named ${name}`);
    return endpoint;
  }

  /**
   * Tell whether a switch is on
   *
   * @param {string} name The name of the switch.
   * @returns {unknown} The on/off attribute.
   */
  function isOn(name: string): unknown {
    return getSwitch(name).getAttribute(OnOff, 'onOff');
  }

  /**
   * Tell whether the motion sensor of the momentary switch detects motion
   *
   * @returns {boolean | undefined} The occupancy.
   */
  function isMotionDetected(): boolean | undefined {
    return getSwitch('Doorbell Sensor').getAttribute(OccupancySensing, 'occupancy')?.occupied;
  }

  /**
   * Tell whether the contact sensor of the ordinary switch is closed
   *
   * @returns {unknown} The state of the contact.
   */
  function isContactClosed(): unknown {
    return getSwitch('Guest Mode Sensor').getAttribute(BooleanState, 'stateValue');
  }

  /**
   * Wait
   *
   * @param {number} timeInMs How long, in milliseconds.
   * @returns {Promise<void>} Resolves after the wait.
   */
  async function wait(timeInMs: number): Promise<void> {
    await new Promise((resolve) => {
      setTimeout(resolve, timeInMs);
    });
  }

  /**
   * Wait for longer than the momentary switch stays on
   *
   * @returns {Promise<void>} Resolves after the wait.
   */
  async function waitPastAutoOff(): Promise<void> {
    await wait(autoOffAfterInSeconds * 1000 * 2);
  }

  beforeAll(async () => {
    await createTestEnvironment();
    await createServerNode(6300);
    await startServerNode();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(async () => {
    await stopServerNode();
    vi.restoreAllMocks();
  });

  test('should throw an error if matterbridge is not the required version', () => {
    expect(() => new VirtualDevicesPlatform({ ...matterbridge, matterbridgeVersion: '2.0.0' }, log, createConfig())).toThrow(
      'This plugin requires Matterbridge version >= "3.10.10". Please update Matterbridge from 2.0.0 to the latest version in the frontend.',
    );
  });

  test('should warn when there is nothing to create', async () => {
    const empty = initializePlugin(matterbridge, log, createConfig());
    addMatterbridge(empty);
    await empty.onStart();
    expect(log.warn).toHaveBeenCalledWith('No virtual devices to create: add a switch or a dimmer in the setup page of the plugin');
    expect(empty.getDevices()).toHaveLength(0);
    expect(empty.getSetupState()).toMatchObject({ switches: [], needsRestart: false });
    await empty.onShutdown();
  });

  test('should create a device for each valid switch', async () => {
    const switches = [
      { name: 'Doorbell', autoOffAfterInSeconds, sensor: 'motion' },
      { name: 'Guest Mode', autoOff: false, sensor: 'contact' },
      {},
      { name: 'Plain', autoOffAfterInSeconds },
    ];
    platform = initializePlugin(matterbridge, log, createConfig({ switches }));
    expect(log.warn).toHaveBeenCalledWith('The switch at position 3 in the configuration has no name: it is left out');
    addMatterbridge(platform);
    await platform.onStart('Vitest');
    await platform.onConfigure();
    expect(platform.getDevices()).toHaveLength(5);
    expect(getSwitch('Doorbell').getAttribute(BridgedDeviceBasicInformation, 'nodeLabel')).toBe('Doorbell');
    expect(getSwitch('Doorbell').serialNumber).toBe(getSwitchSerial('Doorbell'));
    expect(isOn('Doorbell')).toBe(false);
    expect(isOn('Guest Mode')).toBe(false);
  });

  test('should tell apart names that differ only by a space', () => {
    expect(getSwitchSerial('Lamp 1')).not.toBe(getSwitchSerial('Lamp1'));
  });

  test('should turn a momentary switch off by itself every time it is turned on', async () => {
    for (let press = 0; press < 2; press++) {
      await getSwitch('Doorbell').invokeBehaviorCommand(OnOff, 'on');
      expect(isOn('Doorbell')).toBe(true);
      await vi.waitFor(() => expect(isOn('Doorbell')).toBe(false), { timeout: 5000 });
    }
  });

  test('should have the sensors follow their switches', async () => {
    // The switch was just turned off by the test before: its sensor follows within moments.
    await vi.waitFor(() => expect(isMotionDetected()).toBe(false));
    await getSwitch('Doorbell').invokeBehaviorCommand(OnOff, 'on');
    await vi.waitFor(() => expect(isMotionDetected()).toBe(true));
    await vi.waitFor(() => expect(isMotionDetected()).toBe(false), { timeout: 5000 });

    expect(isContactClosed()).toBe(true);
    await getSwitch('Guest Mode').invokeBehaviorCommand(OnOff, 'on');
    await vi.waitFor(() => expect(isContactClosed()).toBe(false));
    await getSwitch('Guest Mode').invokeBehaviorCommand(OnOff, 'off');
    await vi.waitFor(() => expect(isContactClosed()).toBe(true));
  });

  test.each([new Error('Not writable'), 'Not writable'])('should log a sensor that fails to follow its switch, and follow it the next time', async (failure) => {
    const sensor = getSwitch('Guest Mode Sensor');
    const errorSpy = vi.spyOn(sensor.log, 'error').mockReturnValue();
    const setAttribute = vi.spyOn(sensor, 'setAttribute').mockRejectedValueOnce(failure);
    await getSwitch('Guest Mode').invokeBehaviorCommand(OnOff, 'on');
    await getSwitch('Guest Mode').invokeBehaviorCommand(OnOff, 'off');
    await vi.waitFor(() => expect(setAttribute).toHaveBeenCalledTimes(2));
    expect(errorSpy).toHaveBeenCalledWith('Could not change what it detects: Not writable');
    expect(isContactClosed()).toBe(true);
    setAttribute.mockRestore();
    errorSpy.mockRestore();
  });

  test('should have no sensor, and still turn off by itself, when none is configured', async () => {
    expect(platform.getDevices().some((device) => device.deviceName === 'Plain Sensor')).toBe(false);
    await getSwitch('Plain').invokeBehaviorCommand(OnOff, 'on');
    expect(isOn('Plain')).toBe(true);
    await vi.waitFor(() => expect(isOn('Plain')).toBe(false), { timeout: 5000 });
  });

  test('should start the time again when a momentary switch is turned off and on early', async () => {
    const partOfTime = autoOffAfterInSeconds * 1000 * 0.6;
    await getSwitch('Doorbell').invokeBehaviorCommand(OnOff, 'on');
    await wait(partOfTime);
    await getSwitch('Doorbell').invokeBehaviorCommand(OnOff, 'off');
    expect(isOn('Doorbell')).toBe(false);
    await getSwitch('Doorbell').invokeBehaviorCommand(OnOff, 'toggle');
    await wait(partOfTime);
    // The time of the first press is over by now, and that of the second is not.
    expect(isOn('Doorbell')).toBe(true);
    await vi.waitFor(() => expect(isOn('Doorbell')).toBe(false), { timeout: 5000 });
  });

  test('should not have the time an app turned the switch on for cut the next press short', async () => {
    const onWithTimedOff = { onOffControl: { acceptOnlyWhenOn: false }, onTime: autoOffAfterInSeconds * 10 + 3, offWaitTime: 0 };
    await getSwitch('Doorbell').invokeBehaviorCommand(OnOff, 'onWithTimedOff', onWithTimedOff);
    await vi.waitFor(() => expect(isOn('Doorbell')).toBe(false), { timeout: 5000 });
    expect(getSwitch('Doorbell').getAttribute(OnOff, 'onTime')).toBe(0);
    await wait(150);
    await getSwitch('Doorbell').invokeBehaviorCommand(OnOff, 'on');
    await wait(autoOffAfterInSeconds * 1000 * 0.8);
    expect(isOn('Doorbell')).toBe(true);
    await vi.waitFor(() => expect(isOn('Doorbell')).toBe(false), { timeout: 5000 });
  });

  test('should leave a switch without auto off on', async () => {
    await getSwitch('Guest Mode').invokeBehaviorCommand(OnOff, 'on');
    await waitPastAutoOff();
    await platform.onConfigure();
    expect(isOn('Guest Mode')).toBe(true);
  });

  test('should leave a momentary switch that is counting down to its timer when configured', async () => {
    await getSwitch('Doorbell').invokeBehaviorCommand(OnOff, 'on');
    await platform.onConfigure();
    expect(isOn('Doorbell')).toBe(true);
    await vi.waitFor(() => expect(isOn('Doorbell')).toBe(false), { timeout: 5000 });
  });

  test.each([new Error('Not writable'), 'Not writable'])('should log a failure to turn itself off', async (failure) => {
    const endpoint = getSwitch('Doorbell');
    const errorSpy = vi.spyOn(endpoint.log, 'error').mockReturnValue();
    const setCluster = vi.spyOn(endpoint, 'setCluster').mockRejectedValueOnce(failure);
    await endpoint.invokeBehaviorCommand(OnOff, 'on');
    await vi.waitFor(() => expect(errorSpy).toHaveBeenCalledWith('Could not turn itself off: Not writable'), { timeout: 5000 });
    setCluster.mockRestore();
    errorSpy.mockRestore();
    await endpoint.invokeBehaviorCommand(OnOff, 'off');
  });

  test('should change the logger level of the devices', async () => {
    await platform.onChangeLoggerLevel(LogLevel.DEBUG);
    expect(getSwitch('Doorbell').log.logLevel).toBe(LogLevel.DEBUG);
  });

  test('should restore the state after a restart, and turn off a momentary switch that was left on', async () => {
    await getSwitch('Doorbell').invokeBehaviorCommand(OnOff, 'on');
    await platform.onShutdown('restart');
    // Closing the server keeps the storage of its endpoints, as a restart of Matterbridge does.
    await stopServerNode();
    await createServerNode(6300);
    await startServerNode();

    platform = initializePlugin(matterbridge, log, { ...platform.config, unregisterOnShutdown: true });
    addMatterbridge(platform);
    await platform.onStart('restart');
    // Right after the start, not half a minute later when Matterbridge configures the platform: the sensors would trip again.
    expect(isOn('Doorbell')).toBe(false);
    expect(isOn('Guest Mode')).toBe(true);
    expect(isContactClosed()).toBe(false);
    await platform.onConfigure();
    expect(isOn('Doorbell')).toBe(false);
    expect(isOn('Guest Mode')).toBe(true);
    expect(isMotionDetected()).toBe(false);
    expect(isContactClosed()).toBe(false);
  });

  test('should store the switches of the setup page, and create a renamed one as a new device after a restart', async () => {
    const saveConfig = vi.spyOn(platform, 'saveConfig').mockReturnValue();
    const requestRestart = vi.spyOn(platform, 'wssSendRestartRequired').mockReturnValue();
    const identify = (name: string): unknown[] => [getSwitch(name).number, getSwitch(name).uniqueId, getSwitch(name).serialNumber];
    const doorbellBefore = identify('Doorbell');
    const guestModeBefore = [identify('Guest Mode'), identify('Guest Mode Sensor')];
    const { state } = (await platform.onFetch('GET', 'setup')) as { state: SetupState };
    expect(state.needsRestart).toBe(false);
    // The switch that was stored without a name is shown, to be corrected.
    expect(state.switches.map(({ name }) => name)).toEqual(['Doorbell', 'Guest Mode', '', 'Plain']);

    // The same switches again, without the one that is not valid: nothing changes in Matter.
    const [doorbell, guestMode, , plain] = state.switches;
    const save = async (revision: string, switches: unknown[], groups: unknown[] = [], dimmers: unknown[] = []): Promise<SetupState> => {
      const reply = (await platform.onFetch('POST', 'setup', {}, { revision, groups, switches, dimmers })) as { state: SetupState };
      return reply.state;
    };
    const saved = await save(state.revision, [doorbell, guestMode, plain]);
    expect(saved.needsRestart).toBe(false);
    expect(requestRestart).not.toHaveBeenCalled();

    // Without groups and dimmers, the configuration has none.
    expect(platform.config).not.toHaveProperty('groups');
    expect(platform.config).not.toHaveProperty('dimmers');

    // One renamed, a group for the two others, and a dimmer.
    const groups = [{ name: 'Modes', pauseSwitch: true }];
    const grouped = [
      { ...doorbell, name: 'Front Door' },
      { ...guestMode, group: 'Modes' },
      { ...plain, group: 'Modes' },
    ];
    const dimmers = [{ name: 'Evening Level', group: 'Modes' }];
    const renamed = await save(saved.revision, grouped, groups, dimmers);
    expect(renamed.needsRestart).toBe(true);
    expect(requestRestart).toHaveBeenCalledTimes(1);
    expect(saveConfig).toHaveBeenLastCalledWith(platform.config);
    const switches = platform.config.switches as SwitchSettings[];
    expect(switches).toEqual(grouped);
    expect(platform.config.groups).toEqual(groups);
    expect(platform.config.dimmers).toEqual(dimmers);

    // The config editor sends back the switches it loaded before: they are stored again as they are.
    saveConfig.mockClear();
    platform.config = { ...platform.config, debug: true };
    await platform.onConfigChanged(platform.config);
    expect(saveConfig).not.toHaveBeenCalled();
    platform.config = { ...platform.config, switches: [] };
    await platform.onConfigChanged(platform.config);
    expect(saveConfig).toHaveBeenCalledWith(expect.objectContaining({ debug: true, groups, switches, dimmers }));

    platform.config.unregisterOnShutdown = false;
    await platform.onShutdown('restart');
    await stopServerNode();
    await createServerNode(6300);
    await startServerNode();
    platform = initializePlugin(matterbridge, log, createConfig({ groups, switches, dimmers }));
    addMatterbridge(platform);
    await platform.onStart('restart');
    await platform.onConfigure();
    expect([identify('Guest Mode'), identify('Guest Mode Sensor')]).toEqual(guestModeBefore);
    for (const [index, value] of identify('Front Door').entries()) expect(value).not.toBe(doorbellBefore[index]);
    expect(platform.getDevices().map((device) => device.deviceName)).not.toContain('Doorbell');
    expect(getSwitch('Evening Level').productName).toBe('Virtual Dimmer');
    expect(platform.getSetupState().needsRestart).toBe(false);
  });

  test('should leave a paused switch and its sensor as they are, except for a time that was running', async () => {
    const pauseSwitch = getSwitch('Modes Paused');
    const guestMode = getSwitch('Guest Mode');
    const refusal = 'The switch is paused';
    expect(isOn('Modes Paused')).toBe(false);
    expect(isOn('Guest Mode')).toBe(true);
    const changed = vi.fn();
    guestMode.subscribeAttribute(OnOff, 'onOff', changed);
    await getSwitch('Plain').invokeBehaviorCommand(OnOff, 'on');
    await pauseSwitch.invokeBehaviorCommand(OnOff, 'on');

    const onWithTimedOff = { onOffControl: { acceptOnlyWhenOn: false }, onTime: 2, offWaitTime: 0 };
    await expect(guestMode.invokeBehaviorCommand(OnOff, 'off')).rejects.toThrow(refusal);
    await expect(guestMode.invokeBehaviorCommand(OnOff, 'toggle')).rejects.toThrow(refusal);
    await expect(guestMode.invokeBehaviorCommand(OnOff, 'onWithTimedOff', onWithTimedOff)).rejects.toThrow(refusal);
    expect(isOn('Plain')).toBe(true);
    await vi.waitFor(() => expect(isOn('Plain')).toBe(false), { timeout: 5000 });
    await expect(getSwitch('Plain').invokeBehaviorCommand(OnOff, 'on')).rejects.toThrow(refusal);
    await waitPastAutoOff();
    expect(isOn('Plain')).toBe(false);
    expect(isOn('Guest Mode')).toBe(true);
    expect(isContactClosed()).toBe(false);
    expect(changed).not.toHaveBeenCalled();
    // A switch in no group is not paused.
    await getSwitch('Front Door').invokeBehaviorCommand(OnOff, 'on');
    expect(isOn('Front Door')).toBe(true);
    await vi.waitFor(() => expect(isOn('Front Door')).toBe(false), { timeout: 5000 });
  });

  test('should still be paused after a restart, until the pause switch is turned off', async () => {
    const { groups, switches } = platform.config as VirtualDevicesPlatformConfig;
    await platform.onShutdown('restart');
    await stopServerNode();
    await createServerNode(6300);
    await startServerNode();
    platform = initializePlugin(matterbridge, log, createConfig({ groups, switches, unregisterOnShutdown: true }));
    addMatterbridge(platform);
    await platform.onStart('restart');
    await platform.onConfigure();
    expect(isOn('Modes Paused')).toBe(true);
    expect(isOn('Guest Mode')).toBe(true);
    expect(isContactClosed()).toBe(false);
    await expect(getSwitch('Guest Mode').invokeBehaviorCommand(OnOff, 'off')).rejects.toThrow('The switch is paused');

    await getSwitch('Modes Paused').invokeBehaviorCommand(OnOff, 'off');
    expect(isOn('Guest Mode')).toBe(true);
    await getSwitch('Guest Mode').invokeBehaviorCommand(OnOff, 'off');
    await vi.waitFor(() => expect(isContactClosed()).toBe(true));
  });

  test('should let the time an app set run out while paused, and start none that is refused', async () => {
    const pauseSwitch = getSwitch('Modes Paused');
    const guestMode = getSwitch('Guest Mode');
    const turnOnFor = async (onTime: number): Promise<unknown> =>
      guestMode.invokeBehaviorCommand(OnOff, 'onWithTimedOff', { onOffControl: { acceptOnlyWhenOn: false }, onTime, offWaitTime: 0 });
    await turnOnFor(5);
    await pauseSwitch.invokeBehaviorCommand(OnOff, 'on');
    expect(isOn('Guest Mode')).toBe(true);
    await vi.waitFor(() => expect(isOn('Guest Mode')).toBe(false), { timeout: 5000 });
    await vi.waitFor(() => expect(isContactClosed()).toBe(true));
    await pauseSwitch.invokeBehaviorCommand(OnOff, 'off');

    // A timer that started despite the refusal would turn the switch off after the group is resumed.
    await guestMode.invokeBehaviorCommand(OnOff, 'on');
    await pauseSwitch.invokeBehaviorCommand(OnOff, 'on');
    await expect(turnOnFor(5)).rejects.toThrow('The switch is paused');
    await pauseSwitch.invokeBehaviorCommand(OnOff, 'off');
    await wait(1000);
    expect(isOn('Guest Mode')).toBe(true);
    await guestMode.invokeBehaviorCommand(OnOff, 'off');
    await vi.waitFor(() => expect(isContactClosed()).toBe(true));
  });

  test('should give a sensor that comes back after it was taken away a new endpoint id, and leave the others theirs', async () => {
    const sensorSerial = `${getSwitchSerial('Front Door')}-M`;
    const idsOf = (): string[] => platform.getDevices().map((device) => device.id);
    expect(idsOf()).toContain(sensorSerial);

    for (const sensor of ['none', 'motion']) {
      await platform.onShutdown('restart');
      const switches = [{ name: 'Front Door', autoOffAfterInSeconds, sensor }];
      platform = initializePlugin(matterbridge, log, createConfig({ switches, unregisterOnShutdown: true }));
      addMatterbridge(platform);
      await platform.onStart('restart');
      await platform.onConfigure();
    }
    expect(idsOf()).toEqual([`${sensorSerial}-1`, getSwitchSerial('Front Door')]);
  });

  test('should stop the timers when shut down, and start no other one', async () => {
    const endpoint = getSwitch('Front Door');
    const setCluster = vi.spyOn(endpoint, 'setCluster');
    // The devices stay in Matter until it stops, and still take commands.
    platform.config.unregisterOnShutdown = false;
    await endpoint.invokeBehaviorCommand(OnOff, 'on');
    await platform.onShutdown();
    expect(platform.getDevices()).toHaveLength(0);
    await endpoint.invokeBehaviorCommand(OnOff, 'off');
    await endpoint.invokeBehaviorCommand(OnOff, 'on');
    await waitPastAutoOff();
    expect(setCluster).not.toHaveBeenCalled();
    expect(log.info).toHaveBeenCalledWith(`Shutting down platform ${pluginName} with reason: no reason provided...`);
  });
});
