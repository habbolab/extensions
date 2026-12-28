# Mod tools

<p>
<img src="people.png" width="410" alt="Mod tools: people">
<img src="banned.png" width="410" alt="Mod tools: banned">
</p>

Keeps order in rooms where you have rights, and opens the client's own moderator tools.

## Order

Open it with `:order`, or from the openclient menu.

- Everybody in the room, with who has rights, who is your friend and who you muted
- Mute for 2, 5 or 10 minutes, kick, and ban for an hour, a day or forever. A kick and a ban ask first
- Click to mute, kick or ban: a click on somebody does it. The first click asks. Friends, staff and people with rights are left
  alone, Esc stops it, and so does leaving the room
- Owners see who is banned, and can unban them

The buttons are only there when the settings of the room let you use them. The hotel does not tell who is muted, so the list has
the people you muted yourself.

## Moderator tools

Type `:mod` to open them. Everything is filled from what the client itself has seen. Moderator requests and actions never reach
the hotel: this window can only send the requests answered here and a visit to a user's room. Anything else it tries is kept in the
client.

- Room info: name, owner, description, tags and who is in the room
- User info: name, look, account age, last online and whether they are online
- Chat logs for a room or a user, kept for the last 40 rooms
- Room visits: the rooms a user was seen in, including your own
- The room's user list (`:uc`): everyone in the room, with users, bots and pets apart
