# extensions

The extension store of [openclient](https://github.com/habbolab/openclient): small scripts that add windows, commands
and tools to the game, installed in one click.

![Chat log, Room info and Wired overview from the store](docs/images/store.png)

**[Open the store in openclient](https://habbolab.github.io/openclient)** ·
**[openclient](https://github.com/habbolab/openclient)** ·
**[Write an extension](https://github.com/habbolab/openclient/blob/main/docs/extensions.md)** ·
**[Design windows with openGlaze](https://github.com/habbolab/openglaze)**

In the game, open the settings menu, pick openclient and then Store, or type :store in a room.

## In the store

| | Extension | What it does |
|---|---|---|
| <img src="extensions/chatlog/icon.png" width="32" alt=""> | [Chat log](extensions/chatlog) | Keeps every line said in the room in a window you can scroll and copy. |
| <img src="extensions/activity-log/icon.png" width="32" alt=""> | [Activity log](extensions/activity-log) | Remembers everything that happens, with search, profiles of people and rooms, alerts and statistics. |
| <img src="extensions/room-tools/icon.png" width="32" alt=""> | [Super Room Tools](extensions/room-tools) | Copies rooms and sections with all their wired, and builds them again. |
| <img src="extensions/auto-greet/icon.png" width="32" alt=""> | [Auto greet](extensions/auto-greet) | Says hello to everyone who walks into the room. Turn it on under Settings. |
| <img src="extensions/room-export/icon.png" width="32" alt=""> | [Room export](extensions/room-export) | Lists every furni and user in the room, and copies them as JSON. |
| <img src="extensions/no-typing/icon.png" width="32" alt=""> | [No typing bubble](extensions/no-typing) | Others no longer see the typing bubble above you while you write. |
| <img src="extensions/mod-tools/icon.png" width="32" alt=""> | [Mod tools](extensions/mod-tools) | The client's moderator tools, filled with what the client sees. Nothing moderator-like is sent to the hotel. |
| <img src="extensions/room-info/icon.png" width="32" alt=""> | [Room info](extensions/room-info) | Everything about the room you are in, and everyone in it. |
| <img src="extensions/outfits/icon.png" width="32" alt=""> | [Outfits](extensions/outfits) | Save the looks you like and put one on with a click. |
| <img src="extensions/furni-finder/icon.png" width="32" alt=""> | [Furni finder](extensions/furni-finder) | Search the furni in the room by name and walk to it. |
| <img src="extensions/catalog-watch/icon.png" width="32" alt=""> | [Catalog watch](extensions/catalog-watch) | Shows what changed when the hotel updates its catalog: pages, offers and prices. |
| <img src="extensions/wired-overview/icon.png" width="32" alt=""> | [Wired overview](extensions/wired-overview) | Every wired stack in the room in one list, with what is in each stack. |
| <img src="extensions/trade-blocker/icon.png" width="32" alt=""> | [Trade blocker](extensions/trade-blocker) | Refuses trades from people who are not your friend. |
| <img src="extensions/market-average/icon.png" width="32" alt=""> | [Market average](extensions/market-average) | Shows the marketplace price of a furni when you click it in a room. |
| <img src="extensions/plant-care/icon.png" width="32" alt=""> | [Plant care](extensions/plant-care) | Treats all monster plants in the room in one go. |
| <img src="extensions/packet-triggers/icon.png" width="32" alt=""> | [Packet triggers](extensions/packet-triggers) | When a packet arrives, is sent, or a key is pressed, sends a packet of your own. |
| <img src="extensions/pib-plus/icon.png" width="32" alt=""> | [PIB+](extensions/pib-plus) | Place wall items anywhere, on the floor or in the black around the room, and turn them with R. |
| <img src="extensions/admin-mode/icon.png" width="32" alt=""> | [Admin mode](extensions/admin-mode) | Shows ids, types, owners and positions in the info panel of furni and users. |

You can also add an extension that is not in the store: paste its GitHub link under Add from a link in the
Extensions tab.

## Windows with openGlaze

[openGlaze](https://github.com/habbolab/openglaze) designs windows in Habbo's own layout XML, drawn by a live
openclient. Put the saved `.xml` in the extension's folder and list it under `layouts` in `extension.json`; the client
hands its text to the script in `ext.layouts`, and `ext.ui.layout` builds the window:

```json
{
 "name": "My window",
 "version": "1.0.0",
 "files": ["my-window.js"],
 "layouts": ["windows/my_window.xml"]
}
```

```js
const ext = oc.extension();
const win = ext.ui.layout(ext.layouts["windows/my_window.xml"], { menu: "My window", command: ":my_window" });
win.click("save", () => win.text("title", win.value("greeting")));
win.open();
```

Download zip in openGlaze gives this folder ready made. `ext.ui.layout` needs a recent openclient, so set `client`
to keep older ones from installing it.

[Trade blocker](extensions/trade-blocker) and [Plant care](extensions/plant-care) are made this way.

## Adding an extension

### To this repository

Make a folder under `extensions/` with:

- `extension.json`, see the fields below;
- `README.md`, shown on the extension's page in the openclient window, with its screenshots on top;
- `icon.png`, at most 64 by 64; transparent edges are trimmed;
- the scripts, and any screenshots and layouts it lists.

Then run `node build.mjs` to write `index.json`. `node build.mjs --check` runs on every push and pull request.

| Field | What it sets |
|---|---|
| `id` | the store id; the folder name unless set here |
| `name`, `description`, `author`, `version` | what the store shows, all required; `version` is like `1.0.0` |
| `icon`, `color`, `homepage` | the logo, the accent colour like `#377998` and an https link for players |
| `uses` | what it does, see [Uses](#uses) |
| `client` | the oldest openclient build it works with, like `">=2026.12.19"`; older clients show it in the store but do not install it |
| `files` | the scripts, in the order they run |
| `settings` | a settings window in the openclient window |
| `screenshots` | up to three PNGs, shown above the readme |
| `images` | more PNGs the script draws itself |
| `layouts` | up to 32 window layout XML files of up to 256 KB, for `ext.ui.layout` |
| `readme` | another file to show instead of `README.md` |
| `reviewed` | `false` to have the store ask before it installs; a folder here is reviewed when it is merged |

Paths are relative to the folder and stay inside it. PNGs are at most 256 KB.

### From somewhere else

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

`icon` in `index.json` is an https address shown in the store. `source` is one of:

| Source | Example |
|---|---|
| a folder in this repository | `"extensions/chatlog/"` |
| a repository | `github:owner/repo`, `github:owner/repo/folder`, or its github.com address |
| a folder on the web | the https address of a folder with an `extension.json` |

With `commit` the store installs that exact version, and a new version is a new `commit`; without it, the latest.

### Uses

| Use | Means it |
|---|---|
| `packets` | reads or changes packets |
| `send` | sends messages |
| `game` | reads the room |
| `storage` | keeps data |
| `client` | wraps or changes the client's own code |

### Reviewed

An extension can do anything the client can, with the account that is logged in. An entry is `"reviewed": true` once
its code has been read. For an entry from elsewhere, that is when `reviewed.json` maps its id to its `commit`. The
store asks the player to confirm before it installs one that is not reviewed.

## Contributing

1. Add or change a folder under `extensions/`, or an entry in `index.json`.
2. Raise `version` in `extension.json` for any change to an extension, so installed copies update.
3. Run `node build.mjs` and `node --test`; both run on every push and pull request.
4. Open a pull request. Code from elsewhere is marked reviewed only once a maintainer adds its commit to
   `reviewed.json`.

## License

[MIT](LICENSE)
