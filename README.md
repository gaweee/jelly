# Jelly cards for Home Assistant

Install the full collection or one card. Every card includes its own visual editor, styles, icons and font. Use your existing Home Assistant entities. You can build a dashboard without writing YAML or installing a separate integration for Jelly.

## Start with one card

1. Copy a built file such as `dist/cards/jelly-curtain-card.js` to `/config/www/jelly/` on Home Assistant. For the collection, use `dist/jelly.js` instead.
2. In dashboard resources, add `/local/jelly/jelly-curtain-card.js` or `/local/jelly/jelly.js` as a **JavaScript module**. Refresh your browser.
3. Edit your dashboard, select **Add card**, and search for **Jelly Curtain**. Choose your cover, set the display name, and save. For two curtains, add a layer for each cover and select their roles.
4. Open the card's visual editor again to adjust any of these choices.

A standalone module needs no other Jelly file. Pick one distribution per card to avoid carrying old versions. The first registered definition stays active until the browser reloads.

## Card catalog

| Picker name | Standalone filename | Visual setup |
|---|---|---|
| Activity | jelly-activity-card.js | Show recorded and live changes for selected areas, domains and individual entities. |
| Agenda | jelly-agenda-card.js | Select a calendar, number of weeks, event list and location visibility. |
| Camera | jelly-camera-card.js | Select a camera and still-image refresh interval. |
| Clock | jelly-clock-card.js | Choose time format, time zone, optional subtitle or text entity. |
| Curtain | jelly-curtain-card.js | Select a single cover or ordered curtain layers, roles and optional tilt. |
| Device | jelly-device-card.js | Select a toggle, image and up to four action shortcuts. |
| Generic | jelly-generic-card.js | A simple toggle with an optional display name. |
| Group Toggle | jelly-group-toggle-card.js | Discover group members or list your own. Exclude individual rows from the master switch. |
| HVAC | jelly-hvac-card.js | Set a climate entity and temperature rail options. |
| Image | jelly-image-card.js | Choose a local image URL, fit and border style. |
| Knob | jelly-knob-card.js | Choose a dimmer, fan, climate device or number. A second climate entity can share commands. |
| Placeholder | jelly-placeholder-card.js | Reserve space while a device is being set up. |
| Printer | jelly-printer-card.js | Choose a status sensor and optional progress, time, alert and image settings. |
| Scene | jelly-scene-card.js | Order scenes or scripts and optionally track the selection in an HA helper. |
| Sensor Graph | jelly-sensor-graph.js | Select one or two numeric sensors and a history range. Chart.js is bundled. |
| SIP | jelly-sip-card.js | Add named destinations. The device must support the configured URI handler. No numbers are supplied. |
| Solar | jelly-solar-card.js | Choose live power, today's production and optional consumption sensors. |
| Toggle | jelly-toggle-card.js | Select a controllable entity, name and image or icon. |
| TV | jelly-tv-card.js | Select a media player for read-only playback and artwork. |
| Vacuum | jelly-vacuum-card.js | Select a vacuum and optional battery sensor and image. |
| Weather | jelly-weather-card.js | Choose a weather entity, forecast length and precipitation display. |

The collection implements cards. Dashboard arrangements, scripts, helpers, device credentials and integrations stay in your own installation. Never put passwords, access tokens or private call credentials into card options or public web files.

See [installation, upgrades and testing](INSTALL.md) and [third-party notices](THIRD-PARTY.md).

## Script shortcuts

In Device or Knob, select a script as a shortcut. Scroll to the matching **Shortcut inputs** section. Home Assistant supplies the script’s published controls, such as an entity picker or a number slider. For an extra variable, enter its name, choose Text, Number, Switch, List or Group, and press **Add input**. Set its value and save the card. Changing the shortcut to a different script clears its previous inputs. Existing saved parameters load automatically.


## Activity

Select **Areas** and **Tracked domains** to follow matching devices in those areas. Add individual entities to include them regardless of area or domain. With no area selected, a specific entity list takes precedence. With neither areas nor individual entities, the selected domains apply everywhere.

Activity requests Home Assistant history (48 hours and 200 entries by default), then displays it alongside live updates. Only entities covered by Recorder have historical data. A missing history result can also mean no data in the chosen time window. The card never changes Recorder. It no longer writes browser history. Old browser entries are ignored. The editor labels its examples **Sample events** and never requests history or subscribes to changes.

Power changes take priority over simultaneous level adjustments. Meaningful adjustments such as brightness changes while on are automatic. Cosmetic changes are ignored. Enter a time group size, choose its unit and optionally name it. Clear a group's size to remove it. Timestamps use the Home Assistant profile's date order, clock and time zone.
