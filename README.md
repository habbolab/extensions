# extensions

The extension store of [openclient](https://github.com/habbolab/openclient). In the game, open the settings menu,
choose openclient and go to the Store tab, or type :store in a room.

| Extension | What it does |
|---|---|
| [Chat log](extensions/chatlog) | Keeps every line said in the room in a window you can scroll and copy. |
| [Auto greet](extensions/auto-greet) | Says hello to everyone who walks into the room. Turn it on under Settings. |
| [Room export](extensions/room-export) | Lists every furni and user in the room, and copies them as JSON. |
| [No typing bubble](extensions/no-typing) | Others no longer see the typing bubble above you while you write. |
| [Mod tools](extensions/mod-tools) | The client's moderator tools, filled with what the client sees: room info, user info, chat logs, room visits and the users in the room. Nothing moderator-like is sent to the hotel. |
| [Room info](extensions/room-info) | Everything about the room you are in: owner, settings, event, layout, furni and moderation, and everyone in it. |
| [Outfits](extensions/outfits) | Save the looks you like and put one on with a click. |
| [Furni finder](extensions/furni-finder) | Search the furni in the room by name and walk to it. |
| [Catalog watch](extensions/catalog-watch) | When the hotel updates its catalog, shows what changed: new and removed pages, and new and removed offers with their prices. |
| [Wired overview](extensions/wired-overview) | Every wired stack in the room in one list, with what is in each stack. |
| [Trade blocker](extensions/trade-blocker) | Refuses trades from people who are not your friend. |
| [Market average](extensions/market-average) | Shows the marketplace price of a furni when you click it in a room. |
| [Plant care](extensions/plant-care) | Treats all monster plants in the room in one go. |
| [Packet triggers](extensions/packet-triggers) | When a packet arrives, is sent, or a key is pressed, send a packet of your own. |
| [PIB+](extensions/pib-plus) | Move and place wall items anywhere, on the floor or in the black around the room; R turns them. |
| [Admin mode](extensions/admin-mode) | Shows ids, types, owners and positions in the info panel of furni and users. |

[The extension guide](https://github.com/habbolab/openclient/blob/main/docs/extensions.md) describes the API.

## Adding an extension

To add one to this repository, make a folder under `extensions/` with its `extension.json`, `README.md`, `icon.png` and
scripts, then run `node build.mjs` to write `index.json`. `node build.mjs --check` runs on every push and pull
request.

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
`packets` (reads or changes packets), `send` (sends messages), `game` (reads the room), `storage` (keeps data),
`client` (wraps or changes the client's own code).

An extension's folder holds an `extension.json` (`name`, `description`, `author`, `version`, `icon`, `color`,
`homepage`, `uses`, `settings`, `screenshots` and `files`, the scripts in the order they run), an `icon.png` of at
most 64 by 64 (transparent edges are trimmed) and a `README.md`, which the openclient window shows on the extension's
page with its screenshots on top. `icon` in `index.json` is shown in the store.
`id` is the folder name unless `extension.json` sets another. `client` (`">=2026.12.19"`) is the oldest openclient
build the extension works with; older clients show it in the store but do not install it.

An extension can do anything the client can, with the account that is logged in. An entry is `"reviewed": true` once
its code has been read; for an entry from elsewhere, that is when `reviewed.json` maps its id to its `commit`;
the store asks the player to confirm before it installs one that is not. With `commit` the
store installs that exact version, and a new version is a new `commit`; without it, the latest.

Anyone can also add an extension without the store: paste its GitHub link under Add from a link in the Extensions tab.
