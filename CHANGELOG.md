# Matterbridge Virtual Devices changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.4.0] - Dev branch

### Added

- [dimmers]: Add dimmers, in a list of their own in the setup page and in the configuration file. A dimmer is a dimmable light, which keeps its brightness while it is off and through a restart, and can be in a group. The switches you have stay the devices they are.
- [sensors]: Add water leak, freeze and rain sensors, and smoke and carbon monoxide alarms, to the sensors that can follow a switch.

## [0.3.0] - 2026-12-24

### Added

- [groups]: Put switches in groups in the setup page. A group can have a pause switch in your Matter apps: while it is on, the switches of the group and their sensors stay as they are, and nothing turns them on or off. The switches you have stay the devices they are.

### Changed

- [setup]: Sort the switches in the setup page by name, and put a button to add a switch below the list too.
- [setup]: Call the setting **Turns itself off**, with **Never** in place of **Stays on**, as such a switch also stays off, and say what a linked sensor does.

## [0.2.0] - 2026-12-24

### Added

- [setup]: Add a setup page, with one line for each switch, a search, a way to add a list of names at once, and what is wrong with a switch shown as you type. Open it from the row of the plugin on the home page of Matterbridge.

### Changed

- [config]: The switches are no longer in the config editor of Matterbridge: the setup page replaces it. The configuration file stays as it is, and the switches you have stay the devices they are.

## [0.1.0] - 2026-12-23

### Added

- [switches]: Create virtual switches from the plugin configuration: momentary ones, which turn themselves off after a set time, and ordinary ones, which keep their state.
- [sensors]: Add an optional motion or contact sensor to a switch, which detects something while the switch is on.
