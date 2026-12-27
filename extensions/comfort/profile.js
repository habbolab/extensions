const ext = oc.extension();
const { options } = ext.parts;

let open = null;
const show = (profile) => {
  const { _window: view, _data: data, _manager: manager } = profile;
  if (!view || !data?._isHidden || data.userId === manager?.avatarId) return;
  const known = data.guilds.length > 0 || data.friendCount > 0 || data._totalBadges > 0 || data.achievementScore > 0;
  const shown = ext.active && options.profiles && known;
  view.findChildByName("bottom").visible = shown;
  view.findChildByName("full_profile_hidden").visible = !shown;
};
ext.wrap("ExtendedProfileWindowCtrl", "refreshHeader", function (next, ...args) {
  const result = next(...args);
  open = this;
  show(this);
  return result;
});
options.watch((key) => key === "profiles" && open && show(open));
ext.own(() => open && show(open));
