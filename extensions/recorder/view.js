const ext = oc.extension();
const { View, xml, INK, roomId, roomName, onVisit, tape, record, showPicture, SAVES, download, fileSize } = ext.parts;
const { about, menu, well, picture, CARD } = xml;

const CAMERAS = [["still", "Still camera"], ["follow", "Follow"], ["pan", "Slow pan"]];
const FORMATS = [["video", "Video"], ["gif", "GIF"]];
const SIZES = [[1, "Full size"], [0.5, "Half size"]];
// A GIF is large, so it can not be as long as a video.
const LENGTHS = { video: [5, 10, 30, 60, 120], gif: [5, 10, 30] };
const FIRST = CARD + 8;
const SECOND = FIRST + 32;
const PREVIEW = SECOND + 32;

const options = ext.state({ camera: "still", format: "video", seconds: 10, share: 1 }, { persist: true });
const chosen = ext.state({ user: null });
onVisit((named) => !named && (chosen.user = null));

const users = () => ext.game.room?.users ?? [];
const followed = () => (users().some((user) => user.index === chosen.user) ? chosen.user : ext.game.me?.index);
const seconds = () => Math.min(options.seconds, LENGTHS[options.format].at(-1));
const clock = (time) => `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, "0")}`;
const long = (time) => `${Math.round(time * 10) / 10} seconds`;

const start = ext.guard(() => record({ mode: options.camera, user: followed(), format: options.format, seconds: seconds(), share: options.share }), "recording the room");
const save = () => download(tape.made.blob, tape.made.name);

function card() {
  const { running, made } = tape;
  if (running)
    return {
      title: `${clock(running.time / 1000)} of ${clock(running.seconds)}`,
      from: `${running.frame.width} x ${running.frame.height} pixels`,
      status: running.writing ? "Writing" : "Recording",
      tone: running.writing ? INK.soft : INK.red,
      buttons: running.writing ? [] : [["Stop", running.stop]],
    };
  return {
    title: made ? long(made.seconds) : roomId() ? "Nothing recorded" : "No room",
    from: made ? `${made.width} x ${made.height} pixels` : "",
    status: !SAVES ? "Saving needs the browser" : made ? "Recorded" : "",
    tone: SAVES ? INK.green : INK.soft,
    counts: made ? `${made.type.toUpperCase()}, ${fileSize(made.blob)}` : "",
    buttons: SAVES ? [roomId() ? ["Record", start] : null, made ? ["Save", save] : null] : [],
  };
}

const half = (w) => (w - 8) / 2;
const third = (w) => Math.floor((w - 16) / 3);
const pages = {
  record: {
    xml: (w, h) =>
      about(0, 0, w, "record", "none") +
      menu(0, FIRST, half(w), "camera") +
      menu(half(w) + 8, FIRST, half(w), "user") +
      ["format", "seconds", "share"].map((name, at) => menu(at * (third(w) + 8), SECOND, third(w), name)).join("") +
      well(0, PREVIEW, w, h - PREVIEW, "preview_well", picture(6, 6, w - 12, h - PREVIEW - 12, "preview")),
    setUp(view) {
      view.menu("camera", CAMERAS, options.ref("camera"));
      view.menu("user", () => users().map((user) => [user.index, user.name]), { get: followed, set: (index) => (chosen.user = index) });
      view.menu("format", FORMATS, options.ref("format"));
      view.menu("seconds", () => LENGTHS[options.format].map((time) => [time, long(time)]), { get: seconds, set: (time) => (options.seconds = time) });
      view.menu("share", SIZES, options.ref("share"));
    },
    draw(view) {
      const { running, made } = tape;
      view.show("user", options.camera === "follow");
      view.card("record", card());
      // Twice a second is enough to see what is being recorded.
      showPicture(view, "preview", running?.frame ?? made?.frame, running ? `live ${Math.floor(running.time / 500)}` : made?.version);
    },
  },
};

const view = new View({
  id: "recorder",
  title: "Recorder",
  pages,
  head: () => ["Recorder", roomId() ? roomName() : "No room"],
  watch: [ext.game, options, chosen, tape, { watch: onVisit }],
  command: ":record",
});
ext.parts.view = view;
