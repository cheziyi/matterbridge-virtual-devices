# Matterbridge Virtual Devices

[![Node.js CI](https://github.com/cheziyi/matterbridge-virtual-devices/actions/workflows/build.yml/badge.svg)](https://github.com/cheziyi/matterbridge-virtual-devices/actions/workflows/build.yml)
[![powered by](https://img.shields.io/badge/powered%20by-matterbridge-blue)](https://www.npmjs.com/package/matterbridge)

Create virtual devices in Apple Home, Google Home, Alexa, Home Assistant and other Matter apps, to trigger automations and scenes or to remember a state. It is a [Matterbridge](https://matterbridge.io) plugin, similar to homebridge-dummy for Homebridge.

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

## Switches

Add a switch in the plugin configuration in the Matterbridge frontend, then restart Matterbridge.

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

Good to know:

- A switch appears as an outlet, the on/off device every Matter app shows. Apple Home can show it as a switch: choose **Show As** in the settings of the accessory.
- Turning on a momentary switch that is already on does not make it stay on longer. Turn it off and on again to start the time again.
- An ordinary switch keeps its state when Matterbridge restarts. A momentary switch that was on is turned off.
- If you take a switch or a sensor out of the configuration and add it back later, it can come back as a new device in your Matter apps.
- The name is the identity of a switch. A renamed switch is a new device, which has to be put in its room and its automations again: to change only what an app shows, rename it in the app.

### Sensors

A switch can have a sensor that follows it: turn the switch on, and the sensor detects something until the switch is off again. Use it for notifications, or in an app that starts an automation from a sensor and not from a switch.

| Sensor    | While the switch is on | While it is off |
| --------- | ---------------------- | --------------- |
| `motion`  | Motion detected        | No motion       |
| `contact` | Open                   | Closed          |

The sensor is a device of its own, named after its switch, such as `Doorbell Sensor`. Changing `motion` to `contact`, or back, makes a new device. If an app misses the short press of a momentary switch, make the switch stay on for longer.

## Development

Each kind of device has its own file in [src/devices](./src/devices). A device does not know the others: [createDevices.ts](./src/devices/createDevices.ts) creates them and links those that follow another one, such as a sensor and its switch. To add a kind of device:

1. Add its class in `src/devices`, built on `createVirtualEndpoint` from [virtualDevice.ts](./src/devices/virtualDevice.ts).
2. Read its settings in [config.ts](./src/config.ts), and add them to [matterbridge-virtual-devices.schema.json](./matterbridge-virtual-devices.schema.json).
3. Create it in `createDevices.ts`. A device that is on or off can implement `OnOffSource` to have a linked sensor.

See [TOOLCHAIN.md](./TOOLCHAIN.md) for the toolchain, [STYLEGUIDE.md](./STYLEGUIDE.md) for the conventions, [CONTRIBUTING.md](./CONTRIBUTING.md) to contribute and [CHANGELOG.md](./CHANGELOG.md) for the changes.

## License

Licensed under the [Apache License 2.0](./LICENSE). Built from the [Matterbridge plugin template](https://github.com/Luligu/matterbridge-plugin-template) by Luca Liguori.
