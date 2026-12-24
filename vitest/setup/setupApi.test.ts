/**
 * @file vitest/setup/setupApi.test.ts
 * @description This file contains the tests for the REST API of the setup page.
 * @author Calvin Che
 */

import { handleSetupRequest, type SetupPlatform, type SetupState } from '../../src/setup/setupApi.js';

describe('handleSetupRequest', () => {
  const state: SetupState = { groups: [], switches: [], revision: 'now', needsRestart: false };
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
    const gate = { name: 'Gate', type: 'switch', autoOff: true, autoOffAfterInSeconds: 1, sensor: 'none' };
    expect(handleSetupRequest(platform, 'POST', 'setup', { revision: 'now', groups: [{ name: 'Gates' }], switches: [gate, { name: ' Door ', group: 'Gates' }] })).toEqual({
      ok: true,
      state,
    });
    expect(platform.saveSetup).toHaveBeenCalledWith({ groups: [{ name: 'Gates', pauseSwitch: false }], switches: [gate, { ...gate, name: 'Door', group: 'Gates' }] });
  });

  test.each([
    [undefined, 'The request has no lists of groups and switches'],
    [{ revision: 'now', switches: [] }, 'The request has no lists of groups and switches'],
    [
      { revision: 'before', groups: [], switches: [] },
      'The switches were changed somewhere else since this page was opened. Click Discard to load them, then make your changes again.',
    ],
    [{ revision: 'now', groups: [{ name: 'Gates' }, { name: 'Gates' }], switches: [{}] }, 'Group 2 ("Gates"): Another group has this name'],
    [{ revision: 'now', groups: [], switches: [{ name: 'Gate' }, {}] }, 'Switch 2: Enter a name'],
    [{ revision: 'now', groups: [], switches: [{ name: 'Gate' }, { name: 'Gate' }] }, 'Switch 2 ("Gate"): Another switch has this name'],
  ])('should store nothing for %j', (body, error) => {
    expect(handleSetupRequest(platform, 'POST', 'setup', body)).toEqual({ ok: false, error });
    expect(platform.saveSetup).not.toHaveBeenCalled();
  });
});
