# Packet triggers

Make rules of the form: when this happens, send that.

- **When** is `in:Name` for a message from the game, `out:Name` for a message the client sends, or `key:Combo` for a key, like `key:Ctrl+1`. Modifiers go first, in the order Ctrl, Meta (Cmd or the Windows key), Alt, Shift; letters are the letter on the key, digits the key in the top row.
- **Containing** is optional: the rule only runs when the packet's expression contains this text.
- **Then** is the packet to send, like `{out:AvatarExpression}{i:1}`. Start it with `{in:` to put it into the client instead.
- **After ms** waits before sending.

In **Then**, `$1`, `$2` and so on stand for the values of the packet that set the rule off, in order, and `$name` for a field by its name, like `$text` or `$data.userName`. A rule `in:Whisper` with Then `{out:Chat}{s:"heard: $2"}{i:0}{i:-1}` repeats each whisper out loud.

A rule runs at most four times a second. Packets a rule sends, and your own chat coming back from the hotel, do not set off rules. Keys work while the game has focus, so pick combinations you do not type in chat.

Open it with `:triggers` or from the settings menu.
