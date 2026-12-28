# Script pad

<p>
<img src="list.png" width="410" alt="Script pad: list">
<img src="editor.png" width="410" alt="Script pad: editor">
</p>

Write small scripts in the game and run them. Open it with `:scripts`, or from the settings menu.

A script can do everything you can do in the game: talk, walk, move your furni, trade, spend your credits. Only run what you understand. Scripts you import, and scripts you paste code into, never start by themselves, and you are asked before their first run.

## The window

The list has your scripts, with three examples to begin with. Run and Stop work on the script you picked, and so do Copy, Remove and Export. **Starts by itself** runs a script every time you log in. Export gives scripts as text, and Import takes that text back, or any other code.

In the editor, Tab indents, Shift+Tab goes back, Ctrl+S (or Cmd+S) saves and Ctrl+Enter (or Cmd+Enter) saves and runs. What you typed is kept, also when you did not save it, but only saved code runs. When a script stops by an error, click the error to go to its line.

## In a script

Scripts are JavaScript, and `await` works everywhere.

- `on(event, fn)`: `chat`, `shout`, `whisper`, `message` (all three), `userJoin`, `userLeave`, `furniAdd`, `furniMove`, `furniRemove`, `roomEnter`, `roomLeave`
- `game`: `game.me`, `game.room.users`, `game.room.furni`, `game.whisper(name, text)`, `game.dance()`, `game.use(item)` and the rest
- `say(text)`, `walk(x, y)`
- `wait(ms)`, `every(ms, fn)`
- `packets`: `intercept`, `send`, `inject`, `waitFor`, `request`
- `log(...)` writes to the output, `ui.toast(text)` shows a note
- `storage.get(key, fallback)`, `storage.set(key, value)`, `storage.remove(key)`: kept for this script

```js
on("userJoin", async ({ user }) => {
  await wait(1000);
  log(user.name, "came in");
});
```

`game` and `packets` work as in the [documentation of openclient](https://github.com/habbolab/openclient/blob/main/docs/extensions.md).

Stop takes back everything the script did with these: waits, timers, events and packets. An error stops only the script it is in. A loop without `await` can not be stopped and freezes the game, so put a `wait` in it.
