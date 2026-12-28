# Packet triggers

<p>
<img src="screenshot.png" width="410" alt="Packet triggers">
<img src="edit.png" width="410" alt="Packet triggers: edit">
</p>

Make triggers of the form: when this happens, do that. Open it with `:triggers` or from the settings menu.

## When

- **A packet arrives** or **is sent**: the name of the message, picked from the list below the form.
- **A key is pressed**: press the button and then the key, or write it, like `Ctrl+1`. Modifiers go first, in the order Ctrl, Meta (Cmd or the Windows key), Alt, Shift. Keys work while the game has focus, so pick combinations you do not type in chat.
- **I say a command**: a word like `:hello`, which is then not said in the room.
- **Somebody says**: words that are in what is said, shouted or whispered. Leave it empty for everything. Your own chat does not count.

**Only if** tests a field of the packet. Without a field it looks for the value anywhere in the packet. The table shows the fields of the message, and what was in them the last time.

## Do

- **Send a packet**, like `{out:AvatarExpression}{i:1}`. Start it with `{in:` to put it into the client instead.
- **Block it**: the message does not reach the client, or the hotel.
- **Change its fields**, like `text = hello, styleId = 3`. Put text with a comma in it between quotes.
- **Say a line** in the room.
- **Show a note** on your screen.

`$1`, `$2` and so on stand for the values of the packet that set the trigger off, in order, and `$name` for a field by its name, like `$text` or `$data.userName`. With chat, `$user` is who said it. After a command, `$text` is what you typed behind it and `$1` its first word. A trigger on `in:Whisper` that sends `{out:Chat}{s:"heard: $2"}{i:0}{i:-1}` repeats each whisper out loud.

**Wait** is the time before it is done, in milliseconds. **Try** does it at once, with the last message seen.

## Limits

A trigger runs at most four times a second, and at most once a second when it reacts to chat, says something or shows a note. Blocking and changing have no limit. What a trigger sends does not set off triggers.
