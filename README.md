# Quick Delete for Valenced

Delete messages on Discord mobile with one tap. Quick Delete skips the
**Delete Message** confirmation popup and deletes right away.

- Plugin ID: `fyrek1d.quick-delete`
- Requires `valenced.api >=1.0.0 <2`
- Works with any Discord version your Valenced release supports
- Repository: <https://github.com/fyrek1d/valenced-quick-delete>
- Plugin repository URL: <https://fyrek1d.github.io/valenced-quick-delete>

## Install

### From the repository

Open **Settings > Valenced > Plugins**, tap the gear next to the Plugins header,
add `https://fyrek1d.github.io/valenced-quick-delete`, then install
**Quick Delete** from **Browse Plugins** and enable it.

### Sideload

1. Download `fyrek1d.quick-delete@1.0.2.zip` from
   [`pool/`](https://github.com/fyrek1d/valenced-quick-delete/tree/gh-pages/pool).
2. Open **Settings > Valenced > Plugins**.
3. Settings gear → **Advanced → Install from file**, and pick the ZIP.
4. Enable the plugin.

If tapping **Install from file** and picking the ZIP shows no dialog at all, the
file never reached Valenced: the picker only accepts `application/zip` files.
Download the ZIP with your phone's browser and pick it from **Downloads** in
the system file picker, or use the repository URL above instead.

Sideloaded plugins do not receive repository updates.

## How it works

Long-press a message and tap **Delete Message**: the message is deleted at once.

The plugin watches the ways Discord can show that confirmation:

1. Discord's legacy alert module (`show`, which opens `legacy-alert-<n>`
   alerts). This is what current Discord uses for Delete Message, and catching
   it skips the popup before it is built.
2. `AlertActionCreators.openAlert`, Discord's alert system.
3. The `AlertModal` design component, for confirmations rendered by a wrapper
   component.
4. React Native's built-in `Alert.alert`.

An alert counts as the delete confirmation only when its title is exactly
Discord's own **Delete Message** string in your language, read from Discord's
translations, with English as a fallback. The plugin then presses the alert's
single destructive (red) button, or the single button labelled **Delete**. For
Discord's legacy alerts (keys like `legacy-alert-0`), which take callbacks rather
than buttons, it calls the alert's `onConfirm`. When it can't tell what confirms,
it leaves the popup alone and logs a warning listing the alert's prop names.
Every other alert is shown unchanged.

There is no undo: a tapped **Delete Message** deletes immediately. Disable the
plugin to bring the confirmation back.

## Troubleshooting

Open Valenced's **Debug Logs** and filter for `Quick Delete:`.

- `watching for "Delete Message" confirmations.` means the plugin started.
- `deleted without confirmation (...)` means a delete was confirmed, and how.
- `alert "<key>" is not a delete confirmation, showing it.` lists alerts that
  were left alone. If the delete popup still appears, its key shows up here;
  report that line.
- `found the ... alert but not its confirm button ... Props: ...` means the
  popup was recognised but its shape changed; report the whole line. It lists
  prop names and types, component names and button labels only, no message
  content.
- `hooked the legacy alert module.` means path 1 above is active.

## Development

```sh
bun install
bun run build        # build the plugin JS
bun run test         # unit tests for alert matching
bun run smoke        # bundle against a mock Valenced runtime
bun run lint:types && bun run lint
bun run package      # ZIP into pool/ and regenerate index.json
```

```
plugins/quick-delete/
  manifest.json
  js/index.ts          patches: openAlert, AlertModal JSX, Alert.alert
  js/lib/match.ts      title matching + confirm button lookup (pure)
  tests/match.test.ts
```

Pushing to `main` runs the release workflow, which packages any new version and
publishes it to the `gh-pages` branch that GitHub Pages serves.

## Verification

- Unit tests cover title matching (case, spacing, translations, near-misses) and
  confirm button lookup, including giving up when it is ambiguous.
- The smoke test runs the built bundle against a mock runtime: direct alerts,
  wrapped alerts (confirmed once across re-renders, then dismissed), native
  alerts, translated titles, untouched non-delete alerts, and cleanup.
- Not yet tested on a device. The Delete Message alert structure is inferred,
  not read from Discord's source; the logs above report what actually happens.
