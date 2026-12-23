/**
 * @file apps/frontend/src/app.ts
 * @description The setup page of the Matterbridge Virtual Devices plugin. Matterbridge serves it at /plugins/matterbridge-virtual-devices/ and it talks to the plugin through api/<path> below that address.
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

import { loadSwitches } from './actions.js';
import { drawPage } from './page.js';
import { setPage } from './render.js';
import { hasChanges } from './state.js';
import { adoptHostTheme } from './theme.js';

window.addEventListener('beforeunload', (event) => {
  if (hasChanges()) event.preventDefault();
});

setPage(drawPage);
adoptHostTheme();
void loadSwitches();
