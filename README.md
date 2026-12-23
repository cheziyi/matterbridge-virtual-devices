# Matterbridge Virtual Devices

[![npm version](https://img.shields.io/npm/v/matterbridge-virtual-devices.svg)](https://www.npmjs.com/package/matterbridge-virtual-devices)
[![npm downloads](https://img.shields.io/npm/dt/matterbridge-virtual-devices.svg)](https://www.npmjs.com/package/matterbridge-virtual-devices)
[![Node.js CI](https://github.com/cheziyi/matterbridge-virtual-devices/actions/workflows/build.yml/badge.svg)](https://github.com/cheziyi/matterbridge-virtual-devices/actions/workflows/build.yml)
[![CodeQL](https://github.com/cheziyi/matterbridge-virtual-devices/actions/workflows/codeql.yml/badge.svg)](https://github.com/cheziyi/matterbridge-virtual-devices/actions/workflows/codeql.yml)
[![codecov](https://codecov.io/gh/cheziyi/matterbridge-virtual-devices/branch/main/graph/badge.svg)](https://codecov.io/gh/cheziyi/matterbridge-virtual-devices)
[![license](https://img.shields.io/npm/l/matterbridge-virtual-devices.svg)](./LICENSE)

[![powered by](https://img.shields.io/badge/powered%20by-matterbridge-blue)](https://www.npmjs.com/package/matterbridge)

Create virtual switches and sensors in Apple Home, Google Home, Alexa, Home Assistant and other Matter apps, **to trigger automations and scenes or to remember a state**. No hardware, no cloud and no account.

It is a [Matterbridge](https://matterbridge.io) plugin, similar to homebridge-dummy for Homebridge.

## Why this plugin

- **Switches that turn themselves off.** A momentary switch goes off after the time you set, from 0.1 seconds to a day, so it is ready to trigger your automation again.
- **Switches that remember.** An ordinary switch stays on until something turns it off, and keeps its state when Matterbridge restarts: use one for a guest or holiday mode.
- **Sensors that follow a switch.** Add a motion or contact sensor to a switch, for notifications and for automations that start from a sensor: see [Sensors](#sensors).
- **It is built for restarts.** A sensor matches its switch again as soon as the plugin starts, and a momentary switch that was left on is turned off.

## Requirements

- Matterbridge 3.10.10 or later.
- Node.js 22.13 or later (22, 24 or 26).

## Installation

In the Matterbridge frontend, type `matterbridge-virtual-devices` in the **Install plugins** field and click **Install**, then restart Matterbridge.

From the command line instead:

```bash
npm install -g matterbridge-virtual-devices
matterbridge --add matterbridge-virtual-devices
```

## Configuration

Open the settings of the plugin in the Matterbridge frontend, add your switches, then restart Matterbridge.

### Switches

| Setting            | In the configuration file | Default | What it does                                                                                 |
| ------------------ | ------------------------- | ------- | -------------------------------------------------------------------------------------------- |
| Name               | `name`                    |         | The name in your Matter apps: at most 32 bytes (32 plain letters), different for each switch |
| Turn Off By Itself | `autoOff`                 | `true`  | On: a momentary switch. Off: an ordinary switch, which stays on until something turns it off |
| Turn Off After     | `autoOffAfterInSeconds`   | `1`     | How long a momentary switch stays on, in seconds, from 0.1 to 86400                          |
| Sensor             | `sensor`                  | `none`  | `motion` or `contact`: add a sensor that follows the switch, see [Sensors](#sensors)         |

For example:

```json
{
  "name": "matterbridge-virtual-devices",
  "type": "DynamicPlatform",
  "switches": [
    { "name": "Goodnight" },
    { "name": "Doorbell", "autoOffAfterInSeconds": 5, "sensor": "motion" },
    { "name": "Hallway Timer", "autoOffAfterInSeconds": 120 },
    { "name": "Guest Mode", "autoOff": false }
  ]
}
```

### Sensors

A switch can have a sensor that follows it: turn the switch on, and the sensor detects something until the switch is off again. Use it for notifications, or in an app that starts an automation from a sensor and not from a switch.

| Sensor    | While the switch is on | While it is off |
| --------- | ---------------------- | --------------- |
| `motion`  | Motion detected        | No motion       |
| `contact` | Open                   | Closed          |

The sensor is a device of its own, named after its switch, such as `Doorbell Sensor`.

### Debugging

| Setting                | In the configuration file | Default | What it does                                                            |
| ---------------------- | ------------------------- | ------- | ----------------------------------------------------------------------- |
| Enable Debug           | `debug`                   | `false` | Logs more, for debugging                                                |
| Unregister On Shutdown | `unregisterOnShutdown`    | `false` | Removes every device from Matter when Matterbridge stops, for debugging |

## Good to know

- **A switch appears as an outlet**, the on/off device every Matter app shows. Apple Home can show it as a switch: choose **Show As** in the settings of the accessory.
- **A second press does not add time.** Turning on a momentary switch that is already on does not make it stay on longer. Turn it off and on again to start the time again.
- **An app can miss a short press.** If a sensor or an automation does not react to a momentary switch, make the switch stay on for longer.
- **The name is the identity of a switch.** A renamed switch is a new device, which has to be put in its room and its automations again: to change only what an app shows, rename it in the app.
- **Changing the kind of sensor makes a new device**, from `motion` to `contact` or back.
- **A device that comes back can be a new one.** If you take a switch or a sensor out of the configuration and add it back later, it can come back as a new device in your Matter apps.

## Development

The plugin is developed from the [Matterbridge plugin template](https://github.com/Luligu/matterbridge-plugin-template); see its README for the dev container and the toolchain, and [STYLEGUIDE.md](./STYLEGUIDE.md) and [AGENTS.md](./AGENTS.md) for the conventions.

```bash
npm install
npm link matterbridge        # with matterbridge installed globally
npm run build                # the plugin, into dist
npm run test:coverage
npm run lint
```

The plugin's source is in [src](./src), and its tests follow the same layout under [vitest](./vitest):

| Path                         | What it holds                                                                                              |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------- |
| [module.ts](./src/module.ts) | The platform: the Matterbridge entry point, which registers the devices and brings them in line at a start |
| [config.ts](./src/config.ts) | The configuration: its model and its validation                                                            |
| [devices/](./src/devices)    | One file for each kind of device, what they share, and how they are created and linked                     |

To add a kind of device:

1. Add its class in `src/devices`, built on `createVirtualEndpoint` from [virtualDevice.ts](./src/devices/virtualDevice.ts). A device does not know the others.
2. Read its settings in `config.ts`, and add them to [matterbridge-virtual-devices.schema.json](./matterbridge-virtual-devices.schema.json).
3. Create it in [createDevices.ts](./src/devices/createDevices.ts), which also links a device that follows another one. A device that is on or off can implement `OnOffSource` to have a linked sensor.

## License

[Apache-2.0](./LICENSE)
