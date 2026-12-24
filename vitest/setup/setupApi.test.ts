/**
 * @file vitest/setup/setupApi.test.ts
 * @description This file contains the tests for the REST API of the setup page.
 * @author Calvin Che
 */

import { handleSetupRequest, type SetupPlatform, type SetupState } from '../../src/setup/setupApi.js';

describe('handleSetupRequest', () => {
  const state: SetupState = { groups: [], switches: [], dimmers: [], revision: 'now', needsRestart: false };
  const platform = { getSetupState: vi.fn(() => state), saveSetup: vi.fn() } satisfies SetupPlatform;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('should send the stored switches', () => {
    expect(handleSetupRequest(platform, 'GET', 'setup')).toEqual({ ok: true, state });
  });

  test('should serve nothing else', () => {
    expect(handleSetupRequest(platform, 'GET', 'devices')).toBeUndefined();
    expect(handleSetupRequest(platform, 'PUT', 'setup')).toBeUndefined();
  });

  test('should store valid switches', () => {
    const gate = { name: 'Gate', autoOff: true, autoOffAfterInSeconds: 1, sensor: 'none' };
    expect(
      handleSetupRequest(platform, 'POST', 'setup', {
        revision: 'now',
        groups: [{ name: 'Gates' }],
        switches: [gate, { name: ' Door ', group: 'Gates' }],
        dimmers: [{ name: 'Evening ' }],
      }),
    ).toEqual({
      ok: true,
      state,
    });
    expect(platform.saveSetup).toHaveBeenCalledWith({
      groups: [{ name: 'Gates', pauseSwitch: false }],
      switches: [gate, { ...gate, name: 'Door', group: 'Gates' }],
      dimmers: [{ name: 'Evening' }],
    });
  });

  test.each([
    [undefined, 'The request has no lists of groups, switches and dimmers. Reload the page, then make your changes again.'],
    [{ revision: 'now', groups: [], switches: [] }, 'The request has no lists of groups, switches and dimmers. Reload the page, then make your changes again.'],
    [
      { revision: 'before', groups: [], switches: [], dimmers: [] },
      'The setup was changed somewhere else since this page was opened. Click Discard to load it, then make your changes again.',
    ],
    [{ revision: 'now', groups: [{ name: 'Gates' }, { name: 'Gates' }], switches: [{}], dimmers: [] }, 'Group 2 ("Gates"): Another group has this name'],
    [{ revision: 'now', groups: [], switches: [{ name: 'Gate' }, {}], dimmers: [] }, 'Switch 2: Enter a name'],
    [{ revision: 'now', groups: [], switches: [{ name: 'Gate' }, { name: 'Gate' }], dimmers: [] }, 'Switch 2 ("Gate"): Another switch or dimmer has this name'],
    [{ revision: 'now', groups: [], switches: [{ name: 'Gate' }], dimmers: [{ name: 'Gate' }] }, 'Dimmer 1 ("Gate"): Another switch or dimmer has this name'],
  ])('should store nothing for %j', (body, error) => {
    expect(handleSetupRequest(platform, 'POST', 'setup', body)).toEqual({ ok: false, error });
    expect(platform.saveSetup).not.toHaveBeenCalled();
  });
});
