/**
 * @file apps/frontend/src/render.ts
 * @description Draws the setup page. The page is handed in by app.ts, so that the actions can call for a redraw without this file depending on them.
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

import type { Child } from './dom.js';
import type { Field } from './state.js';

let page: (() => Child[]) | undefined;

/**
 * Tell what the page draws
 *
 * @param {() => Child[]} draw Draws the page.
 * @returns {void}
 */
export function setPage(draw: () => Child[]): void {
  page = draw;
}

/**
 * Draw the page again
 *
 * Only for a change of what is on the page. What is typed goes to the state without a redraw, which would take the
 * field away while its text is being composed.
 *
 * @returns {void}
 */
export function render(): void {
  const root = document.getElementById('app');
  if (root === null || page === undefined) return;
  root.replaceChildren(...page().filter((child): child is Node | string => child !== false && child !== null && child !== undefined));
}

/**
 * Go to a field of a group, a switch or a dimmer, with its text selected
 *
 * @param {number} key The key of its row.
 * @param {Field} [field] The field.
 * @returns {void}
 */
export function focusField(key: number, field: Field = 'name'): void {
  const control = document.getElementById(`${field}-${key}`);
  if (control === null) return;
  control.focus({ preventScroll: true });
  if (control instanceof HTMLInputElement) control.select();
  // Not at the edge, where the bars that stay in view would cover it.
  control.scrollIntoView({ block: 'center' });
}
