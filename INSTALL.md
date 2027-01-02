# Install and develop Jelly

## Using Home Assistant

The HACS frontend entry uses the complete `dist/jelly.js` bundle. For manual installation, copy the chosen built JavaScript file into a folder in `/config/www` and use the corresponding `/local` URL as a dashboard module. See the [card catalog](README.md) for filenames. Only files under the public web folder are needed by browsers. Keep dashboard exports and environment files elsewhere.

In a storage-mode dashboard, enable Advanced Mode in your profile if the Resources option is hidden. Under Settings → Dashboards, open Resources from the menu and register the module. Reload the browser, edit a view and search for Jelly in Add card. Use a Sections view to resize cards. If a device is missing, first check that it appears under the expected HA domain and is accessible to the current user. A blank picker preview can mean the required domain has no entities yet.

For example, choose Group Toggle, select a light group and review its discovered members. Customize names or icons and exclude an item from the master switch. To use your own fixed order, copy the members into explicit rows. Reopen the editor and check your choices before using the master switch. For a paired climate knob, both devices must support the selected setting. For separate control, use two knobs.

For upgrades, keep the previous file and resource URL. Replace each resource only once, change its version query or filename, then reload all browsers. Restore the previous URL and refresh to roll back. Do not reuse names for different content without clearing browser caches.

## Wall views

Install the complete bundle once. Pages and Layout use the same visual layout controls. Place child widgets directly into the Pages grid. Avoid nesting Pages inside another page. A single Jelly Pages card manages switching locally and works without any special dashboard strategy.

For an installation that needs a browser path per page, the bundle also registers the Home Assistant dashboard strategy `custom:jelly-pages`. Its settings use the same `floors` mapping and `visible_floors` list as the card. The strategy generates one panel view per visible path with URL sync enabled. Keep the page identifiers stable when a kiosk uses them as startup URLs. Confirm direct loads, Back, Forward and wraparound before replacing the original dashboard. The optional panel directory requires a compatible client and a separately provisioned local identity.

Store your configuration with your HA backups. Retain the previous resource URL, bundle and dashboard together for rollback. Keep the collection and its asset files on matching versions.

## Building from source

Use Node 22.12 or newer and npm. Run these commands from the repository root.

```sh
npm ci --ignore-scripts
npm run build
npm test
```

Tests use Chrome with Playwright. Set JELLY_BROWSER=chromium to use an installed Playwright Chromium distribution. The test uses an isolated page, fixture data and editor events. It does not need a Home Assistant token. Verify the actual editor controls in your own HA version before release.

The build generates the shared bundle and one self-contained module per standalone card under dist/cards. Each standalone build includes its template, editor, common styling and the libraries it uses. The standalone modules support side-by-side installation. Use the full bundle for many cards to share assets.

To add a card, supply matching JavaScript, CSS and HTML under src/cards, import it from src/jelly.js and register its picker metadata through src/register.js. Implement a schema or a custom editor, provide a stub for empty installations and test an edit, save and reload. Rebuild generated files from source.

Optional SSH installation uses an explicit target. Set HA_SSH_TARGET to the intended user and host. HA_WWW_PATH defaults to /config/www/jelly. Set JELLY_CARD to a single filename without its .js extension, or leave it unset for the collection. Run npm run deploy only for an intended deployment. It replaces that file and leaves dashboard registration to the administrator.
