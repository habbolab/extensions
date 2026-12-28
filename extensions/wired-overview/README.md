# Wired tools

<p>
<img src="stacks.png" width="270" alt="Wired tools: stacks">
<img src="stack.png" width="270" alt="Wired tools: stack">
<img src="sort.png" width="270" alt="Wired tools: sort">
</p>

Every wired stack in the room, with what is in it. Open it with `:wired` or from the settings menu.

## Stacks

Pick a stack to see how many boxes it has and whether they are in order, to have it shown in the room, or to walk to it.
Boxes shows them one by one with their height, from the top down.

- **Open** opens the box in the client's own editor
- **Read** asks what a box holds: its text, its variables, how many furni are picked and how long it waits. Nothing is read
  until you ask for it
- **Up** and **Down** move a box within its stack
- Search finds stacks by the kind of box and, once they are read, by text and variable
- **Copy** takes the list as text

## Sort

Puts the boxes of one stack, or of every stack, in the order you choose: triggers, selectors, conditions, add-ons, effects,
variables. The boxes swap heights and stay on their tile. You need rights to change wired in the room.

What a stack does stays the same. Boxes of one kind keep their order, and so do effects together with the add-ons that do
something to them, such as text placeholders and execute in order. Add-ons of variables and filters of selectors go with
those. A stack where two boxes of a kind are at one height is left alone, as it can not be seen which one goes first.

Tick the box below the order to sort a stack by itself when you place a box on it.

## Picked furni

With a wired box open, `:cw` lets go of all the furni that is picked in it. Nothing changes until you save the box.
