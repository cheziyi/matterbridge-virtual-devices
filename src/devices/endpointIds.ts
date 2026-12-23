/**
 * @file src/devices/endpointIds.ts
 * @description This file contains the endpoint ids of the virtual devices, which give a device that comes back after it was taken away a new id.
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

import { isValidInteger, isValidObject } from 'matterbridge/utils';

/** The endpoint ids of the devices, as they are stored. */
export interface StoredEndpointIds {
  /** The serial numbers of the devices built last. */
  built: string[];
  /** How many times each device ever built was brought back after it was taken away, by its serial number: from 1, the count after it in its endpoint id. */
  generations: Record<string, number>;
}

/**
 * Tell whether a stored value is the endpoint ids of the devices
 *
 * @param {unknown} value The stored value.
 * @returns {boolean} True when the serial numbers are strings and the counts are whole numbers.
 */
function isStoredEndpointIds(value: unknown): value is StoredEndpointIds {
  if (!isValidObject(value)) return false;
  const stored: Record<string, unknown> = { ...value };
  if (!Array.isArray(stored.built) || !stored.built.every((serial) => typeof serial === 'string')) return false;
  return isValidObject(stored.generations) && Object.values(stored.generations).every((generation) => isValidInteger(generation, 0));
}

/**
 * The endpoint ids of the devices, which give a device that comes back after it was taken away a new id
 *
 * matter.js keeps the endpoint number of every id it has seen, and gives it back to an endpoint with that id, whether
 * or not the endpoint was there meanwhile. Apple Home cannot change the settings of a device that comes back under the
 * number it had before it was taken away. So a device that was built before, but not last time, gets a new id, with a count
 * after its serial number, and matter.js gives it a new number. The devices that stay keep their ids, and their numbers with them.
 */
export class EndpointIds {
  private readonly builtLast: ReadonlySet<string>;
  private readonly generations: Map<string, number>;
  private readonly built = new Set<string>();

  /**
   * Start from the stored ids
   *
   * @param {unknown} [stored] The ids as `toStore` gave them. Without valid ones, every device gets its serial number as its id.
   */
  constructor(stored?: unknown) {
    const ids = isStoredEndpointIds(stored) ? stored : undefined;
    this.builtLast = new Set(ids?.built);
    this.generations = new Map(Object.entries(ids?.generations ?? {}));
  }

  /**
   * Get the endpoint id of a device, and count the device among the ones built
   *
   * Edge cases:
   *  - a device never built before -> its serial number
   *  - a device built last time -> the id it had
   *  - a device built before, but not last time -> its serial number with a count one higher than it had
   *
   * @param {string} serial The serial number of the device.
   * @returns {string} The endpoint id.
   */
  resolve(serial: string): string {
    let generation = this.generations.get(serial) ?? 0;
    if (this.generations.has(serial) && !this.builtLast.has(serial)) generation++;
    this.generations.set(serial, generation);
    this.built.add(serial);
    return generation === 0 ? serial : `${serial}-${generation}`;
  }

  /**
   * Describe the ids for storage, once the devices are created
   *
   * @returns {StoredEndpointIds} The serial numbers built and the counts.
   */
  toStore(): StoredEndpointIds {
    return { built: [...this.built], generations: Object.fromEntries(this.generations) };
  }
}
