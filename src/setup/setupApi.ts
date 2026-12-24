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

import { readStoredSetup } from '../config.js';
import { findProblems, type Setup } from '../switchRules.js';

/** The stored groups, switches and dimmers, those the plugin leaves out included. */
export interface SetupState extends Setup {
  /** Changes whenever the stored groups, switches or dimmers do: a page that was loaded before cannot save over them. */
  revision: string;
  /** Whether what is stored reaches Matter at the next start of Matterbridge. */
  needsRestart: boolean;
}

/** What each request carries back when it worked, by its method and its path. The setup page reads its replies by it. */
export interface SetupReplies {
  'GET setup': { state: SetupState };
  'POST setup': { state: SetupState };
}

/** Every reply says whether the request worked, so the page never has to read an HTTP status. */
export type SetupReply = ({ ok: true } & SetupReplies[keyof SetupReplies]) | { ok: false; error: string };

/** The part of the platform the setup page reaches. */
export interface SetupPlatform {
  getSetupState: () => SetupState;
  saveSetup: (setup: Setup) => void;
}

/**
 * Say what is wrong with the first group, switch or dimmer that is not valid
 *
 * @param {Setup} setup The groups, the switches and the dimmers.
 * @returns {string | undefined} Its place, its name and what is wrong, or undefined when all are valid.
 */
function describeFirstProblem(setup: Setup): string | undefined {
  const problems = findProblems(setup);
  const describe = (kind: string, list: readonly { name: string }[], found: readonly (string | undefined)[]): string[] =>
    list.flatMap(({ name }, index) => (found[index] === undefined ? [] : [`${kind} ${index + 1}${name === '' ? '' : ` ("${name}")`}: ${found[index]}`]));
  return [...describe('Group', setup.groups, problems.groups), ...describe('Switch', setup.switches, problems.switches), ...describe('Dimmer', setup.dimmers, problems.dimmers)][0];
}

/**
 * Store the groups, the switches and the dimmers the setup page sends, all of them or none
 *
 * Edge cases:
 *  - what is stored changed since the page loaded it -> refused
 *  - a group, a switch or a dimmer without a valid name of its own -> refused, with its name and what is wrong
 *  - any other setting that is not valid -> the value the plugin uses for it, as in a configuration edited by hand
 *
 * @param {SetupPlatform} platform The platform.
 * @param {unknown} body The request body: the groups, the switches and the dimmers, and the revision they were changed from.
 * @returns {SetupReply} The reply.
 */
function saveSetup(platform: SetupPlatform, body: unknown): SetupReply {
  const request: Record<string, unknown> = isValidObject(body) ? { ...body } : {};
  // All of them, so that a page of a version without dimmers, still open after an update, does not delete them.
  if (![request.groups, request.switches, request.dimmers].every((list) => isValidArray(list))) {
    return { ok: false, error: 'The request has no lists of groups, switches and dimmers. Reload the page, then make your changes again.' };
  }
  if (request.revision !== platform.getSetupState().revision) {
    return { ok: false, error: 'The setup was changed somewhere else since this page was opened. Click Discard to load it, then make your changes again.' };
  }
  const setup = readStoredSetup(request);
  const problem = describeFirstProblem(setup);
  if (problem !== undefined) return { ok: false, error: problem };
  platform.saveSetup(setup);
  return { ok: true, state: platform.getSetupState() };
}

/**
 * Serve one request of the setup page
 *
 * Paths: `GET setup` and `POST setup`.
 *
 * @param {SetupPlatform} platform The platform.
 * @param {string} method The HTTP method.
 * @param {string} [path] The path after `api/`.
 * @param {unknown} [body] The parsed JSON body.
 * @returns {SetupReply | undefined} The reply, or undefined for a path that is not served, which Matterbridge answers with 404.
 */
export function handleSetupRequest(platform: SetupPlatform, method: string, path?: string, body?: unknown): SetupReply | undefined {
  if (path !== 'setup') return undefined;
  if (method === 'GET') return { ok: true, state: platform.getSetupState() };
  return method === 'POST' ? saveSetup(platform, body) : undefined;
}
