const ext = oc.extension();
const { xml, INK, rules, rankNow, check, verdict, picking, pickUser, stopPicking, startStation, cut } = ext.parts;
const { menu, table } = xml;

// The one you are looking at, and what was read of them.
const seen = ext.state({ person: null, badges: null, profile: null });

const userOf = (id) => ext.game.room?.users.find((user) => user.kind === "user" && user.id === id);
function read({ id, name, figure = "", motto = "" }) {
  Object.assign(seen, { person: { id, name, figure, motto }, badges: null, profile: null });
  ext.packets.send("GetSelectedBadges", id);
  ext.packets.send("GetExtendedProfile", id, false);
}
ext.packets.intercept("in", "HabboUserBadges", ({ values }) => {
  if (values.userId === seen.person?.id) seen.badges = values.selectedBadges.map(({ badgeCode }) => badgeCode).filter(Boolean);
});
ext.packets.intercept("in", "ExtendedProfile", ({ values }) => {
  const data = values.data;
  if (!data || data.userId !== seen.person?.id) return;
  seen.profile = { hidden: Boolean(data._isHidden), online: data.onlineStatus, group: data.guilds?.find((guild) => guild.favourite)?.groupName ?? "", score: data.achievementScore, created: data.creationDate };
});
// Motto and clothes as they are in the room now.
const facts = () => {
  const { person, badges, profile } = seen;
  const now = userOf(person.id) ?? person;
  return { motto: now.motto, figure: now.figure, badges, profile };
};

const choices = () => [[0, "Choose a person"], ...(ext.game.room?.users ?? []).filter(({ kind }) => kind === "user").map(({ id, name }) => [id, name]).sort((a, b) => a[1].localeCompare(b[1]))];
const personMenu = (view, name) =>
  view.menu(name, choices, { get: () => (userOf(seen.person?.id) ? seen.person.id : 0), set: (id) => userOf(id) && read(userOf(id)) });
const rankMenu = (view, name) =>
  view.menu(name, () => (rules.ranks.length ? rules.ranks.map((rank, at) => [at, cut(rank.name, 160)]) : [[0, "No ranks yet"]]), rules.ref("at"));

const rowsOf = () => {
  if (!seen.person) return [];
  const rank = rankNow();
  const { badges, profile } = seen;
  const rows = rank ? check(rank, facts()) : [];
  const info = (what, has) => rows.some((row) => row.what === what) || rows.push({ what, needs: "", has, ok: undefined });
  info("Badges worn", badges ? badges.join(", ") || "none" : "Not read");
  info("Favourite group", profile ? profile.group || "none" : "Not read");
  info("Profile", profile ? (profile.hidden ? "Private" : "Public") : "Not read");
  info("Online time", profile ? (profile.online === 2 ? "Hidden" : "Shown") : "Not read");
  return rows;
};
const RESULT = new Map([[true, "Yes"], [false, "Missing"], [null, "?"]]);

const checkPage = {
  xml: (w, h) => xml.about(0, 0, w, "checked", "avatar") + menu(0, 137, (w - 8) >> 1, "rank") + menu(((w - 8) >> 1) + 8, 137, w - ((w - 8) >> 1) - 8, "who") + table(0, 170, w, h - 170, "facts"),
  setUp(view) {
    rankMenu(view, "rank");
    personMenu(view, "who");
    view.table("facts", [["Rule", ({ what }) => what, 0.24], ["Needs", ({ needs }) => needs, 0.27], ["Has", ({ has }) => has, 0.37], ["OK", ({ ok }) => RESULT.get(ok), 0.12]], ({ at }) => at);
  },
  draw(view) {
    const rows = rowsOf().map((row, at) => ({ ...row, at }));
    view.tables.facts.show(rows);
    const pick = [picking.on ? "Stop picking" : "Pick in room", () => (picking.on ? stopPicking() : pickUser(read))];
    const { person, profile } = seen;
    if (!person) return view.card("checked", { title: "Nobody chosen", buttons: [pick] });
    const rank = rankNow();
    const asked = rows.filter(({ ok }) => ok !== undefined);
    const status = rank ? verdict(rank, asked) : "No rank to check";
    const { motto, figure } = facts();
    view.card("checked", {
      figure, title: person.name, from: motto, status,
      tone: !rank ? INK.soft : asked.some(({ ok }) => ok === false) ? INK.red : asked.some(({ ok }) => ok === null) ? INK.amber : INK.green,
      counts: profile ? `Score ${profile.score}` : "", line: profile ? `Here since ${profile.created}` : "",
      buttons: [pick, ["Read again", () => read(userOf(person.id) ?? person)], userOf(person.id) && ["Start station", () => ext.ui.toast(startStation(userOf(person.id)) ? `Station of ${person.name} started` : `${person.name} is on a station already`)]],
    });
  },
};

ext.parts = { ...ext.parts, seen, facts, read, userOf, personMenu, rowsOf, checkPage };
