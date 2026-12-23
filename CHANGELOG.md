# Matterbridge Virtual Devices changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] - Dev branch

### Added

- [setup]: Add a setup page, with one line for each switch, a search, a way to add a list of names at once, and what is wrong with a switch shown as you type. Open it from the row of the plugin on the home page of Matterbridge.
- [switches]: Keep a switch the same device when it is renamed in the setup page, with its room and its automations. The switches you have stay the devices they are.

### Changed

- [config]: The switches are no longer in the config editor of Matterbridge: the setup page replaces it. The configuration file stays valid.

## [0.1.0] - 2026-12-23

### Added

- [switches]: Create virtual switches from the plugin configuration: momentary ones, which turn themselves off after a set time, and ordinary ones, which keep their state.
- [sensors]: Add an optional motion or contact sensor to a switch, which detects something while the switch is on.
