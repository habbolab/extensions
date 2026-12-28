const ext = oc.extension();
const { View, data, story, stories, options, heard, speak, leave, talk, chosen, pick, stopPicking, picking, many, characters, quests, playPages, castPages, questPages, onVisit, roomId, roomName } = ext.parts;

const view = new View({
  id: "rpg_room",
  title: "Room story",
  sections: [["story", "Story"], ["log", "Quest log"], ["cast", "Characters"], ["lines", "Lines"], ["quests", "Quests"], ["file", "File"]],
  pages: { ...playPages, ...castPages, ...questPages },
  head: (page) => ({
    story: ["Story", story()?.title ?? ""],
    log: ["Quest log", ""],
    cast: ["Characters", characters().length ? many(characters().length, "character") : ""],
    lines: ["Lines", ""],
    answers: ["Answers", ""],
    quests: ["Quests", quests().length ? many(quests().length, "quest") : ""],
    steps: ["Steps", ""],
    file: ["File", Object.keys(stories).length ? many(Object.keys(stories).length, "story", "stories") : ""],
  })[page].map((words, at) => (at && picking()) || words),
  foot: () => [ext.game.room ? roomName() : "No room", !ext.game.room ? "" : !story() ? "No story" : options.on ? "Story shown" : "Story hidden"],
  watch: [data, options, talk, chosen, pick, ext.game],
  command: ":story",
  menu: "Room story",
});
view.filled = new Map();
const setUp = view.setUp.bind(view);
view.setUp = () => {
  view.filled.clear();
  setUp();
};

heard.npc = ext.guard((id) => {
  view.open();
  view.go("story");
  speak(id);
}, "talking");

// Nobody waits for a click that can not be stopped.
ext.setInterval(() => pick.what && !view.isOpen && stopPicking(), 400);
onVisit((named) => {
  if (!named) {
    stopPicking();
    leave();
    Object.assign(chosen, { who: 0, line: 0, answer: 0, quest: 0, step: 0 });
  }
  view.render();
});
