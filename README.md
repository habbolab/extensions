# extensions

The extension store of [openclient](https://github.com/habbolab/openclient). In the game, open the settings menu,
choose openclient and go to the Store tab (or type `:store` in a room). The store reads
`https://habbolab.github.io/extensions/index.json`.

| Extension | What it shows |
|---|---|
| [chatlog](extensions/chatlog) | game events and a window with a filter and a table |
| [auto-greet](extensions/auto-greet) | settings from `extension.json`, timers, sending chat |
| [room-export](extensions/room-export) | reading the room's furni and users |
| [no-typing](extensions/no-typing) | blocking outgoing packets, in one line |
| [room-info](extensions/room-info) | a window in the client's own style: a table, an avatar, whispering and walking |
| [outfits](extensions/outfits) | state that is saved in the browser, avatar previews, changing your look |
| [furni-finder](extensions/furni-finder) | searching the room's furni, a toggle that changes a table |
| [catalog-watch](extensions/catalog-watch) | reacting to a message, asking the hotel and hiding the answer from the client, comparing with saved data |
| [mod-tools](extensions/mod-tools) | changing what the client believes, and injecting a message |

[The extension guide](https://github.com/habbolab/openclient/blob/main/docs/extensions.md) describes the API.

## Adding an extension

To add one to this repository, make a folder under `extensions/` with its `extension.json`, `README.md`, `icon.png` and
scripts, then run `node build.mjs` to write `index.json`. `node build.mjs --check` runs on every push and pull request.

For an extension that lives elsewhere, open a pull request that adds an entry to `index.json`:

```json
{
 "id": "my-extension",
 "name": "My extension",
 "description": "One sentence on what it does.",
 "author": "you",
 "version": "1.0.0",
 "icon": "https://raw.githubusercontent.com/you/your-repo/main/icon.png",
 "color": "#377998",
 "homepage": "https://github.com/you/your-repo",
 "uses": ["packets", "send"],
 "source": "github:you/your-repo",
 "commit": "<the full commit hash to install>",
 "reviewed": false
}
```

`source` is a folder in this repository (`"extensions/chatlog/"`), a repository (`github:owner/repo`, `github:owner/repo/folder`,
or its github.com address), or the https address of a folder with an `extension.json`. `uses` says what it does:
`packets` (reads or changes packets), `send` (sends messages), `game` (reads the room), `storage` (keeps data).

An extension's folder holds an `extension.json` (`name`, `description`, `author`, `version`, `icon`, `color`,
`homepage`, `uses`, `settings` and `files`, the scripts in the order they run), an `icon.png` of 64 by 64 and a
`README.md`, which the openclient window shows on the extension's page. `icon` in `index.json` is shown in the store.

An extension can do anything the client can, with the account that is logged in. An entry is `"reviewed": true` once
its code at `commit` has been read; a new version is a new `commit`. Without `commit` the store installs the latest
version, and the player is warned first.

Anyone can also add an extension without the store: paste its GitHub link under Add from a link in the Extensions tab.
