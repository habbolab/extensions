const ext = oc.extension();

// The hotel makes a bought photo from what is drawn, so that has to be the room as it is.
// `prepare(engine)` takes what only your screen has out of the room and returns how to put it back, or nothing.
function forPhoto(prepare) {
  ext.wrap("RoomEngine", "getRenderRoomMessage", function (next, ...args) {
    const canvas = args[5] > -1 ? this.getRoomCanvas(this.activeRoomId, args[5]) : this.getActiveRoomActiveCanvas();
    let back = null;
    try {
      back = canvas && prepare(this);
      if (!back) return next(...args);
      canvas.render(-1, true);
      return next(...args);
    } catch (error) {
      // No photo rather than a false one: a wrap that throws has the client take it anyway.
      ext.fail(error, "a room photo");
      return null;
    } finally {
      if (back) {
        back();
        canvas.render(-1, true);
      }
    }
  });
}
// Keeps the objects that `local(object)` names out of the drawing, until the returned function is called.
const leaveOut = (local) =>
  ext.wrap("RoomSpriteCanvas", "renderObject", function (next, object, id, ...rest) {
    if (!local(object)) return next(object, id, ...rest);
    this._roomObjectCache?.removeObjectCache(id);
    return 0;
  });

ext.parts = { ...ext.parts, forPhoto, leaveOut };
