/**
 * @file vitest/setup/setupApi.test.ts
 * @description This file contains the tests for the REST API of the setup page.
 * @author Calvin Che
 */

import { handleSetupRequest, type SetupPlatform, type SetupState } from '../../src/setup/setupApi.js';

describe('handleSetupRequest', () => {
  const state: SetupState = { switches: [], revision: 'now', needsRestart: false };
  const platform = { getSetupState: vi.fn(() => state), saveSwitches: vi.fn() } satisfies SetupPlatform;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('should send the stored switches', () => {
    expect(handleSetupRequest(platform, 'GET', 'switches')).toEqual({ ok: true, state });
  });

  test('should serve nothing else', () => {
    expect(handleSetupRequest(platform, 'GET', 'devices')).toBeUndefined();
    expect(handleSetupRequest(platform, 'PUT', 'switches')).toBeUndefined();
  });

  test('should store valid switches', () => {
    const gate = { id: 'Gate', name: 'Gate', autoOff: true, autoOffAfterInSeconds: 1, sensor: 'none' };
    expect(handleSetupRequest(platform, 'POST', 'switches', { revision: 'now', switches: [gate, { name: ' Door ' }] })).toEqual({ ok: true, state });
    expect(platform.saveSwitches).toHaveBeenCalledWith([gate, { ...gate, id: 'Door', name: 'Door' }]);
  });

  test.each([
    [undefined, 'The request has no list of switches'],
    [{ revision: 'now' }, 'The request has no list of switches'],
    [{ revision: 'before', switches: [] }, 'The switches were changed somewhere else since this page was opened. Reload the page, then make your changes again.'],
    [{ revision: 'now', switches: [{ name: 'Gate' }, {}] }, 'Switch 2: Enter a name'],
    [{ revision: 'now', switches: [{ name: 'Gate' }, { name: 'Gate' }] }, 'Switch 2 ("Gate"): Another switch has this name'],
  ])('should store nothing for %j', (body, error) => {
    expect(handleSetupRequest(platform, 'POST', 'switches', body)).toEqual({ ok: false, error });
    expect(platform.saveSwitches).not.toHaveBeenCalled();
  });
});
