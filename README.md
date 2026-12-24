# Matterbridge Virtual Devices

[![npm version](https://img.shields.io/npm/v/matterbridge-virtual-devices.svg)](https://www.npmjs.com/package/matterbridge-virtual-devices)
[![npm downloads](https://img.shields.io/npm/dt/matterbridge-virtual-devices.svg)](https://www.npmjs.com/package/matterbridge-virtual-devices)
[![Node.js CI](https://github.com/cheziyi/matterbridge-virtual-devices/actions/workflows/build.yml/badge.svg)](https://github.com/cheziyi/matterbridge-virtual-devices/actions/workflows/build.yml)
[![CodeQL](https://github.com/cheziyi/matterbridge-virtual-devices/actions/workflows/codeql.yml/badge.svg)](https://github.com/cheziyi/matterbridge-virtual-devices/actions/workflows/codeql.yml)
[![codecov](https://codecov.io/gh/cheziyi/matterbridge-virtual-devices/branch/main/graph/badge.svg)](https://codecov.io/gh/cheziyi/matterbridge-virtual-devices)
[![license](https://img.shields.io/npm/l/matterbridge-virtual-devices.svg)](./LICENSE)

[![powered by](https://img.shields.io/badge/powered%20by-matterbridge-blue)](https://www.npmjs.com/package/matterbridge)

Create virtual switches, dimmers and sensors in Apple Home, Google Home, Alexa, Home Assistant and other Matter apps, **to trigger automations and scenes or to remember a state**. No hardware, no cloud and no account.

It is a [Matterbridge](https://matterbridge.io) plugin, similar to homebridge-dummy for Homebridge.

## Why this plugin

- **Many switches at a glance.** The setup page has one line for each device, a search for your switches, and a way to add a whole list of names at once: see [Setup page](#setup-page).
- **Switches that turn themselves off.** A momentary switch goes off after the time you set, from 0.1 seconds to a day, so it is ready to trigger your automation again.
- **Switches that remember.** An ordinary switch stays on or off until something changes it, and keeps its state when Matterbridge restarts: use one for a guest or holiday mode.
- **Dimmers that remember a number.** A dimmer is a light with a brightness, for automations that need more than on or off: see [Dimmers](#dimmers).
- **Sensors that follow a switch.** Add a motion, contact, leak, freeze or rain sensor, or a smoke or carbon monoxide alarm, to a switch, for notifications and for automations that start from a sensor: see [Sensors](#sensors).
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

## Setup page

In the Matterbridge frontend, click the globe in the row of the plugin on the home page. The page lists your groups, your dimmers and your switches by name, one on each line. A switch has:

| Setting          | What it does                                                                                                                                     |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Name             | The name in your Matter apps: at most 32 bytes (32 plain letters), different for each device                                                     |
| Turns itself off | **After** a time, from 0.1 to 86400 seconds: a momentary switch. **Never**: an ordinary switch, which stays on or off until something changes it |
| Linked sensor    | Add a sensor that follows the switch: see [Sensors](#sensors)                                                                                    |
| Group            | The group the switch is in, once there is one: see [Groups](#groups)                                                                             |

**Add several** takes a list of names, one on each line. **Duplicate** adds a switch with the same settings. Nothing changes until you click **Save**, which saves the whole list, and the changes reach your Matter apps when you restart Matterbridge.

A saved switch keeps its name, by which Matter knows it. For another name, click **Duplicate**, name the new switch and delete the old one. The new switch is a new device in your Matter apps, which has to be put in its room and its automations again. To change only what an app shows, rename the switch in that app.

### Dimmers

A dimmer appears as a dimmable light. It starts at full brightness, and keeps the brightness an app sets while it is off and when Matterbridge restarts. Use one to keep a number for your automations, such as how bright the evening should be.

Click **Add a dimmer** and name it. A dimmer has a list of its own in the setup page, with its name and its [group](#groups). It has no sensor and does not turn itself off: use a switch for that. No switch can have the same name. A saved dimmer keeps its name: for another one, add a new dimmer and delete the old one, which makes it a new device in your Matter apps.

Turn a dimmer off to keep its brightness. An app that dims it down to 0 instead also turns it off, but it then comes back at the lowest brightness.

### Sensors

A switch can have a sensor that follows it: turn the switch on, and the sensor detects something until the switch is off again. Use it for notifications, or in an app that starts an automation from a sensor and not from a switch.

| Sensor           | While the switch is on | While it is off |
| ---------------- | ---------------------- | --------------- |
| `motion`         | Motion detected        | No motion       |
| `contact`        | Open                   | Closed          |
| `leak`           | Water leak detected    | No leak         |
| `freeze`         | Freezing detected      | No freezing     |
| `rain`           | Rain detected          | No rain         |
| `smoke`          | Smoke alarm            | No alarm        |
| `carbonMonoxide` | Carbon monoxide alarm  | No alarm        |

Not every app shows every kind of sensor: try one before you build on it.

**Your apps cannot tell a virtual alarm from a real one.** A smoke or carbon monoxide alarm can send critical notifications, also to the people you share your home with, and start any automation you have for an emergency. These sensors detect nothing themselves, and do not replace a real detector.

The sensor is a device of its own, named after its switch, such as `Doorbell Sensor`.

### Groups

Click **Add a group** to put switches and dimmers together, then choose the group on the line of each. Each is in one group at most.

A group with a **Pause switch** adds one more switch to your Matter apps, such as `Doorbells Paused` for the group `Doorbells`. While it is on, the switches and the dimmers of the group are paused:

- They stay on or off, as they are, and so do their sensors. Your apps still show them.
- Nothing turns them on or off, or dims them. An app that tries is told that it did not work, and may show an error. Only a Matter scene stored in Matterbridge is reported as done, though it changes nothing.
- A switch that is on for a time still turns off when its time is over: a momentary switch, or one an app turned on for a while.

Turn the pause switch off, and they work again. Pausing starts no automation of the switches, and lasts through a restart of Matterbridge.

A saved group keeps its name, as a switch does. Deleting a group takes its pause switch out of your Matter apps, and its switches and dimmers work as before.

## Configuration

The switches, the dimmers and the groups are set up in the setup page alone. The Matterbridge config editor of the plugin has:

| Setting                | In the configuration file | Default | What it does                                                            |
| ---------------------- | ------------------------- | ------- | ----------------------------------------------------------------------- |
| Enable Debug           | `debug`                   | `false` | Logs more, for debugging                                                |
| Unregister On Shutdown | `unregisterOnShutdown`    | `false` | Removes every device from Matter when Matterbridge stops, for debugging |

### Configuration file

The setup page stores the groups, the switches and the dimmers in `matterbridge-virtual-devices.config.json`, in the `.matterbridge` folder of your home folder. To edit it by hand, stop Matterbridge first.

```json
{
  "name": "matterbridge-virtual-devices",
  "type": "DynamicPlatform",
  "groups": [{ "name": "Doorbells", "pauseSwitch": true }],
  "switches": [
    { "name": "Goodnight" },
    { "name": "Doorbell", "autoOffAfterInSeconds": 5, "sensor": "motion", "group": "Doorbells" },
    { "name": "Guest Mode", "autoOff": false },
    { "name": "Laundry Flooded", "autoOff": false, "sensor": "leak" }
  ],
  "dimmers": [{ "name": "Evening Level" }]
}
```

Each entry of `switches` has:

| Setting                 | Default | What it does                                                |
| ----------------------- | ------- | ----------------------------------------------------------- |
| `name`                  |         | The name, which every switch needs, and what it is known by |
| `autoOff`               | `true`  | Whether the switch turns itself off                         |
| `autoOffAfterInSeconds` | `1`     | How long it stays on, in seconds                            |
| `sensor`                | `none`  | `none`, or a sensor of the table in [Sensors](#sensors)     |
| `group`                 |         | The name of the group the switch is in                      |

Each entry of `dimmers`, which can be left out, has a `name`, which no switch or other dimmer has, and can have a `group`, as for a switch. The brightness is not in the file: Matter keeps it.

Each entry of `groups`, which can be left out, has:

| Setting       | Default | What it does                                    |
| ------------- | ------- | ----------------------------------------------- |
| `name`        |         | The name of the group, different for each group |
| `pauseSwitch` | `false` | Whether the group has a pause switch in Matter  |

## Good to know

- **A switch appears as an outlet**, and a dimmer as a light. An outlet is the on/off device every Matter app shows. Apple Home can show it as a switch: choose **Show As** in the settings of the accessory.
- **A second press does not add time.** Turning on a momentary switch that is already on does not make it stay on longer. Turn it off and on again to start the time again.
- **An app can miss a short press.** If a sensor or an automation does not react to a momentary switch, make the switch stay on for longer.
- **The name is the identity of a switch or a dimmer.** One renamed in the configuration file is a new device in your Matter apps.
- **Changing the kind of sensor makes a new device**, such as from `motion` to `contact`.
- **A power-on setting goes before a pause.** Some apps can set whether a switch or a dimmer is on or off after a restart, and how bright a dimmer is. That also changes a paused one, and a pause switch that has it.
- **A device that comes back can be a new one.** If you take a switch, a dimmer, a sensor or a pause switch out of the configuration and add it back later, it can come back as a new device in your Matter apps.

## Development

The plugin is developed from the [Matterbridge plugin template](https://github.com/Luligu/matterbridge-plugin-template); see its README for the dev container and the toolchain, and [STYLEGUIDE.md](./STYLEGUIDE.md) and [AGENTS.md](./AGENTS.md) for the conventions.

```bash
npm install
npm link matterbridge        # with matterbridge installed globally
npm run build                # the plugin, into dist
npm run build:frontend       # the setup page, into apps/frontend/build (run npm install in apps/frontend and npm run build first)
npm run test:coverage
npm run lint
```

The plugin's source is in [src](./src), and its tests follow the same layout under [vitest](./vitest):

| Path                                   | What it holds                                                                                              |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| [module.ts](./src/module.ts)           | The platform: the Matterbridge entry point, which registers the devices and brings them in line at a start |
| [config.ts](./src/config.ts)           | The configuration: its model and its validation                                                            |
| [switchRules.ts](./src/switchRules.ts) | What a valid switch, dimmer or group is, for the plugin and the setup page                                 |
| [setup/](./src/setup)                  | The REST API of the setup page                                                                             |
| [devices/](./src/devices)              | One file for each kind of device, what they share, and how they are created and linked                     |

The setup page is a small TypeScript page without a framework, in [apps/frontend](./apps/frontend), which esbuild bundles into one `app.js`. It takes the rules of a valid switch and the types of the API from the plugin, through a TypeScript project reference to the plugin's build, which is why the plugin is built first.

To add a kind of device:

1. Add its class in `src/devices`, built on `createVirtualEndpoint` from [virtualDevice.ts](./src/devices/virtualDevice.ts). A device does not know the others.
2. Read its settings in `config.ts`, and add them to the setup page.
3. Create it in [createDevices.ts](./src/devices/createDevices.ts), which also links a device that follows another one. A device that is on or off can implement `OnOffSource` to have a linked sensor.

## License

[Apache-2.0](./LICENSE)
