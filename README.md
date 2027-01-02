# Jelly cards for Home Assistant

Install the full collection or one card. Every card includes its own visual editor, styles, icons and font. Use your existing Home Assistant entities. You can build a dashboard without writing YAML or installing a separate integration for Jelly.

## Start with one card

1. Copy a built file such as `dist/cards/jelly-curtain-card.js` to `/config/www/jelly/` on Home Assistant. For the collection, use `dist/jelly.js` instead.
2. In dashboard resources, add `/local/jelly/jelly-curtain-card.js` or `/local/jelly/jelly.js` as a **JavaScript module**. Refresh your browser.
3. Edit your dashboard, select **Add card**, and search for **Jelly Curtain**. Choose your cover, set the display name, and save. For two curtains, choose Multiple layers, add each cover and select their roles.
4. Open the card's visual editor again to adjust any of these choices.

A standalone module needs no other Jelly file. Pick one distribution per card to avoid carrying old versions. The first registered definition stays active until the browser reloads.

## Build a wall dashboard

Use the full collection for these five widgets. They share the same child cards, editors and styling.

| Widget | What it does |
|---|---|
| Jelly Pages | One header, clock, tabs, page dots and swipe surface. Add, hide and reorder pages. Choose a start page and whether inactive pages sleep. |
| Jelly Layout | Place widgets in a grid with visual row, column and span controls. Choose a free grid, four rows or a utility strip. The same editor is built into Pages. |
| Jelly Overview | A fixed living, dining and kitchen arrangement. Choose your own light groups, climate units, covers, media player, optional entry buttons, scenes and images. |
| Jelly Home | Select outdoor louvers, a quiz or an agenda. Quiz and agenda are experimental. The agenda reads a calendar only when you configure one. |
| Jelly Apple TV | Choose a player or a unique device name. Optional local artwork and metadata sensors supplement the player state. |

For a first panel, add **Jelly Pages** to a panel view. Pick a page, set a short path and title, choose a layout and add a widget. Select the widget in the grid to change its size or edit its settings. Save and reopen the card to check the result. Use **+ Single widget** for a page devoted to Overview. Keep URL sync off for a card embedded in a normal dashboard. See [installation notes](INSTALL.md) for deep links.

Keep device IDs, destinations and artwork in your own installation. A local image URL must be reachable by the tablet. Files served by Home Assistant under `/local/` can be read without signing in. Keep sensitive images out of that folder. For entry controls, only select authorized UniFi Access buttons and restrict access in Home Assistant. A hidden page or a kiosk is not an access control.

## Standalone card catalog

| Picker name | Standalone filename | Visual setup |
|---|---|---|
| Activity | jelly-activity-card.js | Show recorded and live changes for selected areas, domains and individual entities. |
| Agenda | jelly-agenda-card.js | Select a calendar, number of weeks, event list and location visibility. |
| Camera | jelly-camera-card.js | Choose a default camera and optional additional cameras. Switch on the card or in live view. |
| Clock | jelly-clock-card.js | Date first, with optional time, time zone and a live or fixed subtitle. |
| Curtain | jelly-curtain-card.js | Select a single cover or multiple layers. Set closure presets, move manually and toggle slats. |
| Device | jelly-device-card.js | Read-only entity status with optional connectivity and image. |
| Group Toggle | jelly-group-toggle-card.js | Discover group members or list your own. Exclude individual rows from the master switch. |
| Image | jelly-image-card.js | Upload, browse media or enter a URL. Choose Card or Naked, fit and alignment. |
| Knob | jelly-knob-card.js | Choose a dimmer, fan, climate device or number. A second climate entity can share commands. |
| Printer | jelly-printer-card.js | Choose the connected printer status sensor and an image. |
| Scene | jelly-scene-card.js | Arrange scenes and scripts. Choose which lights and switches confirm each preset. |
| Sensor Graph | jelly-sensor-graph.js | Select one or two numeric sensors and a history range. Chart.js is bundled. |
| SIP | jelly-sip-card.js | Add named destinations. The device must support the configured URI handler. No numbers are supplied. |
| Solar | jelly-solar-card.js | Choose live power and daily production. Optionally show household use or yesterday’s generation at the same local time. |
| Toggle | jelly-toggle-card.js | Choose a compact name and switch row or the full image or icon layout. |
| TV | jelly-tv-card.js | Select a media player for read-only playback and artwork. |
| Vacuum | jelly-vacuum-card.js | Select a vacuum and optional battery sensor and image. |
| Weather | jelly-weather-card.js | Choose a weather entity, forecast length and precipitation display. |

The collection implements cards. Dashboard arrangements, scripts, helpers, device credentials and integrations stay in your own installation. Never put passwords, access tokens or private call credentials into card options or public web files.

See [installation, upgrades and testing](INSTALL.md) and [third-party notices](THIRD-PARTY.md).

## Sensor Graph

Choose one or two numeric sensors. The chart title and the two series labels can be edited independently. Readings use the units reported by Home Assistant. Matching units share an axis. Different units use colour-matched left and right axes.

Choose a default range in the editor. The 24h, 3d, 5d and 7d buttons change the current view without rewriting the dashboard. Enable summaries to see the minimum, arithmetic mean and maximum of numeric samples in that window. The average is per sample, not weighted by elapsed time.

A reported outage breaks the line. When a sensor is unavailable, the header shows the last valid reading and its age if known. Without a recorded outage the card cannot distinguish a silent sensor from an unchanged reading. History comes from Home Assistant, with recorded statistics as a fallback. Summaries of aggregated history describe those recorded samples.

## Scene

Add a scene or script and expand its row. Select the lights and switches that must be **on** and those that must be **off**. These lists only check the result. The scene or script still controls the devices. Include both lists when the exact combination matters. For example, Movie can require a lamp on and the ceiling lights off.

A button highlights when all its listed states match, including after a manual change or reload. The check compares on and off only. An unavailable device disables the affected button. If both lists are empty, the button gives action feedback without a persistent highlight. A preset gets up to five seconds to match after the service responds.

An optional input text or input select helper remembers the selected scene or script ID to break ties between matching presets. Its value cannot override a mismatched light. For an input select, include the full IDs in the options. A tracker failure does not rerun the scene.

Choose Automatic, Horizontal or Vertical for the title. Use the row arrows to reorder entries.

## Knob

Choose an entity in **Basics**. Set the range and step to match the device. **Appearance** controls the dial, room marker and layout. Under **Linked devices**, choose an optional fan or a second climate unit. Tap the fan control for power and hold for speeds. Open **Advanced actions** and choose **Add shortcut** to configure a shortcut. Climate mode buttons replace shortcuts when configured.

A tap on the arc leaves the value unchanged. Drag to a new value and release to apply it, or use the minus and plus buttons. If a thermostat has no target, the card shows a dash and disables temperature changes. With two thermostats, both must report targets. The power and fan controls remain separate.

On an active thermostat controlled directly, **Restore** is available for ten seconds after a temperature change. It restores each unit’s original target, even when they differed. This option does not reverse scripts, power changes or fan actions.

## Image

Select an image in the Home Assistant media picker, upload one or enter a URL such as `/local/logo.png`. Choose **Card** for the rounded Jelly background or **Naked** for a transparent surface. Use artwork with transparency to let the dashboard show through.

**Contain** keeps the whole image visible. **Cover** fills the available space and crops the edges. Alignment positions the image when space remains or controls which part stays visible when cropping. **Stretch** fills both dimensions and can distort proportions. Set the height in grid units and add alt text for meaningful images. The dashboard editor previews changes as you make them.

Existing image paths, `borderless` and `fit: fill` still work. A missing file displays “Image unavailable”. Select a working image to replace it.

## Retired Placeholder cards

Remove old Placeholder cards or replace them with the intended widgets. The former standalone URL and tag display a migration notice for existing dashboards. Once all placeholders are gone, you can remove the standalone Placeholder resource.

## Migrating from HVAC

Add **Jelly Knob**, select the same climate entity and check the temperature limits before removing the old card. For a standalone installation, load `dist/cards/jelly-knob-card.js` first. The retired HVAC file and tag now display a migration message only. Older versions could send a temperature command when rendering.

## Older Generic cards

For a simple row, add **Jelly Toggle** and enable **Compact row**. Only the switch responds to taps in this layout. Existing `custom:jelly-generic-card` configurations and the standalone `jelly-generic-card.js` URL use the same compact implementation. Generic is no longer listed separately in the picker.

## Device and Printer

Device is a status display. Existing power and shortcut settings have no effect. Select an entity, optional name, connectivity sensor and image. A local picture is reduced in the browser and saved in the dashboard. An unavailable image falls back to an icon.

Printer uses a printer integration already connected to Home Assistant. Keep account and API credentials in that integration. Select its status sensor and choose a picture. Existing dashboard mappings are supported. Automatic discovery matches a shared entity prefix such as `sensor.example_status`, `sensor.example_progress`, `sensor.example_remaining`, `sensor.example_current_stage`, `sensor.example_alert` and `binary_sensor.example_spaghetti_detected`. The card displays reported stages and faults. It does not analyse camera images. Offline or missing status hides the current job.

Printer is read-only for all users, including administrators. Paused is a reported status.

## Script shortcuts

In Knob, select a script as a shortcut. Scroll to the matching **Shortcut inputs** section. Home Assistant supplies the script’s published controls, such as an entity picker or a number slider. For an extra variable, enter its name, choose Text, Number, Switch, List or Group, and press **Add input**. Set its value and save the card. Changing the shortcut to a different script clears its previous inputs. Existing saved parameters load automatically.


## Clock

The clock uses the home time zone and profile time format by default. Choose this device or a specific zone for a second clock. The short date uses the profile language and date order. Hide the time when the dashboard already has a clock. The subtitle uses a selected entity when available and falls back to your text. The smallest tiles omit the subtitle. The minute change fades gently unless reduced motion is enabled.

## Activity

Select **Areas** and **Tracked domains** to follow matching devices in those areas. Add individual entities to include them regardless of area or domain. With no area selected, a specific entity list takes precedence. With neither areas nor individual entities, the selected domains apply everywhere.

Activity requests Home Assistant history (48 hours and 200 entries by default), then displays it alongside live updates. Only entities covered by Recorder have historical data. A missing history result can also mean no data in the chosen time window. The card never changes Recorder. It no longer writes browser history. Old browser entries are ignored. The editor labels its examples **Sample events** and never requests history or subscribes to changes.

Power changes take priority over simultaneous level adjustments. Meaningful adjustments such as brightness changes while on are automatic. Cosmetic changes are ignored. Enter a time group size, choose its unit and optionally name it. Clear a group's size to remove it. Timestamps use the Home Assistant profile's date order, clock and time zone.


## Camera

1. Pick a default Home Assistant camera. Add any other cameras to the same card and optionally give them short names.
2. Choose **Fit entire image** to preserve the frame or **Fill and crop** to fill the tile. Adjust the image position to keep the desired area visible.
3. Choose a snapshot interval or **Manual**. Use the refresh button for a new picture. Opening the dashboard or switching cameras requests an initial snapshot.
4. Choose what a tap does. **Open live view** starts muted. You can change the selected camera without closing the dialog. **Open camera details** uses Home Assistant's entity panel. **Do nothing** disables picture taps while keeping the selector and refresh available.

The selector appears only for multiple cameras. Hiding the camera name leaves a compact camera control. Selection is local to each card and resets to the default when the card is recreated. The editor uses labelled illustrations. It never requests a camera frame itself.

The recording dot depends on the selected entity reporting recording. **Last updated** is the time the browser received the picture. A failed refresh dims the old picture and shows its age even when the normal timestamp is hidden. Snapshot loading pauses while the card is off screen, the tab is hidden or the live dialog is open. Actual playback depends on the camera and its Home Assistant stream support.


## Curtain

Choose **Single cover** or **Multiple layers**. The card starts without a device. With no cover selected, the editor provides simulated controls. A preview never operates motors. Covers identified as gates, garage doors or doors are excluded. Check the identity of unclassified covers when assigning one.

Give each layer a name, such as Day or Night, and choose the starting layer by name. Reordering follows the selected layer. Select **Both** or **All** to move the configured layers together. The animated bottom border shows reported closure. For two selected layers, each end represents one layer. Percentages follow the order of the layer buttons.

Positions are **percent closed**. Open is 0%, Half is 50%, and Closed is 100%. Set up to three intermediate presets from 1 to 99. The card translates closure into Home Assistant's percent open. The left and right play buttons start opening and closing independently of presets. Tap the active direction again to pause if the motor supports Stop.

The slat button alternates between horizontal daylight (50% rotation, within two points) and opaque (0%). It requires a stationary, lowered blind and valid position and tilt readings. Disable tilt in the visual editor if your motor uses different endpoints. Choose Automatic, Curtains, Roller blinds or Venetian blinds for the icon.

If any selected layer is unavailable, combined movement is disabled. On layered cards, **Stop all** targets moving motors on this card that are reachable and support stopping, even if another layer is unavailable. Status depends on the cover integration reporting motion. The card also offers Stop for up to 30 seconds after a movement request while waiting for feedback.

## Group Toggle

Choose a group to list its members automatically. Adding manual rows changes which switches appear. With a group selected, the master still controls the group, including members you hide. Clear the group to control only the listed rows.

Select **Exclude from master toggle** to keep a row independent. A dash on the master means some known members are on and others are off. Unavailable rows have no switch. If every member is excluded, only the individual switches remain. Duplicate rows count once, using the first label. Row spacing adapts to height unless you set a density preference.

### Solar readings

Choose a power sensor (W, kW or MW) and a generation sensor that resets at local midnight (Wh, kWh or MWh). If you add household use, choose another daily total. These are separate energy totals. Their difference does not establish grid export or self-consumption.

Bars show hourly mean power in the Home Assistant time zone. Only a positive current-hour measurement during live production can be highlighted. A zero reading after sunset shows Night when the sun entity is available. An unavailable inverter shows the last valid power separately, using cached data or up to a day of recorded history. History gaps remain empty.

The optional yesterday comparison reads the daily sensor at the same local time, refreshed every five minutes. Missing history or a skipped daylight-saving time leaves the comparison unavailable. The visual editor preview skips Recorder queries.

### Toggle controls

Choose a light, switch, fan or input boolean. Tap the full tile or press Enter or Space while it has focus. Compact mode limits activation to the switch. The full tile accepts an uploaded image, a media selection or an existing image URL. If the image cannot load, the selected icon or entity icon remains visible. Switching to compact mode keeps the artwork settings for later.

The switch previews the requested state while awaiting confirmation. Repeat taps are ignored until Home Assistant reports the change, rejects the request, loses contact or the four-second wait expires. After failure or timeout the card shows the latest reported state. It never retries automatically.

### TV

Select a media player and optionally set a display name and a device image. The card is read-only. It uses the player's artwork first, then the device image. With neither, the text fills the card. The device image can be uploaded or chosen from Home Assistant media.

Series, episode, app and channel information depend on the integration. Paused and buffering players show the reported position. During playback the card estimates progress from the player's timestamp. If the estimate would reach the end without confirmation, the card labels the last reported position. Streams without a usable duration or position have no timeline.

### Vacuum

Choose a vacuum, then optionally select a battery sensor and upload a device image. Existing image URLs still work. The card falls back to the entity picture and then the vacuum icon. A dash indicates a missing or invalid battery percentage. A reported zero remains 0%.

Docked shows Charging only with an explicit charging flag. The error state can show a text description from the entity. A failed command adds a temporary notice alongside the latest status. It clears after five seconds or when the vacuum state changes. The card uses the existing vacuum commands. Hardware validation is pending.

### Weather

Choose a weather entity and optionally override the location. Daily forecasts default to five days. Switch off the forecast for a compact current-conditions card. Humidity and feels-like temperature are optional and appear only when the entity reports them.

The daily strip uses Home Assistant’s time zone and display language for calendar labels. The header shows high and low only for the current local date. Arrows identify the high and low. Missing temperatures and probabilities appear as dashes. A range bar needs both temperatures. Celsius and Fahrenheit readings follow the configured temperature system.

The card subscribes to daily forecasts when available and accepts older forecast attributes. It retries failed subscriptions without a fallback after 30 seconds, increasing to five minutes between attempts. Editor previews skip subscriptions.
