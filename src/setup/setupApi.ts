/**
 * @file src/setup/setupApi.ts
 * @description This file contains the REST API the setup page calls through the platform's onFetch: what it sends and takes, and its handler.
 * @author Calvin Che
 * @created 2026-12-23
 * @version 1.0.0
 * @license Apache-2.0
 *
 * Copyright 2026 Calvin Che.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { isValidArray, isValidObject } from 'matterbridge/utils';

import { readStoredSwitches } from '../config.js';
import { findSwitchProblems, type SwitchSettings } from '../switchRules.js';

/** What the setup page shows of the plugin. */
export interface SetupState {
  /** The stored switches, those the plugin leaves out included. */
  switches: SwitchSettings[];
  /** Changes whenever the stored switches do: a page that was loaded before cannot save over them. */
  revision: string;
  /** Whether the stored switches reach Matter at the next start of Matterbridge. */
  needsRestart: boolean;
}

/** What each request carries back when it worked, by its method and its path. The setup page reads its replies by it. */
export interface SetupReplies {
  'GET switches': { state: SetupState };
  'POST switches': { state: SetupState };
}

/** Every reply says whether the request worked, so the page never has to read an HTTP status. */
export type SetupReply = ({ ok: true } & SetupReplies[keyof SetupReplies]) | { ok: false; error: string };

/** The part of the platform the setup page reaches. */
export interface SetupPlatform {
  getSetupState: () => SetupState;
  saveSwitches: (switches: SwitchSettings[]) => void;
}

/**
 * Store the switches the setup page sends, all of them or none
 *
 * Edge cases:
 *  - the stored switches changed since the page loaded them -> refused
 *  - a switch without a valid name of its own -> refused, with its name and what is wrong
 *  - any other setting that is not valid -> the value the plugin uses for it, as in a configuration edited by hand
 *
 * @param {SetupPlatform} platform The platform.
 * @param {unknown} body The request body: the switches, and the revision they were changed from.
 * @returns {SetupReply} The reply.
 */
function saveSwitches(platform: SetupPlatform, body: unknown): SetupReply {
  const request: Record<string, unknown> = isValidObject(body) ? { ...body } : {};
  if (!isValidArray(request.switches)) return { ok: false, error: 'The request has no list of switches' };
  if (request.revision !== platform.getSetupState().revision) {
    return { ok: false, error: 'The switches were changed somewhere else since this page was opened. Click Discard to load them, then make your changes again.' };
  }
  const switches = readStoredSwitches(request.switches);
  const problems = findSwitchProblems(switches);
  const index = problems.findIndex((problem) => problem !== undefined);
  if (index !== -1) return { ok: false, error: `Switch ${index + 1}${switches[index].name === '' ? '' : ` ("${switches[index].name}")`}: ${problems[index]}` };
  platform.saveSwitches(switches);
  return { ok: true, state: platform.getSetupState() };
}

/**
 * Serve one request of the setup page
 *
 * Paths: `GET switches` and `POST switches`.
 *
 * @param {SetupPlatform} platform The platform.
 * @param {string} method The HTTP method.
 * @param {string} [path] The path after `api/`.
 * @param {unknown} [body] The parsed JSON body.
 * @returns {SetupReply | undefined} The reply, or undefined for a path that is not served, which Matterbridge answers with 404.
 */
export function handleSetupRequest(platform: SetupPlatform, method: string, path?: string, body?: unknown): SetupReply | undefined {
  if (path !== 'switches') return undefined;
  if (method === 'GET') return { ok: true, state: platform.getSetupState() };
  return method === 'POST' ? saveSwitches(platform, body) : undefined;
}
