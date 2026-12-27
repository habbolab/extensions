const ext = oc.extension();
const { run, tick, problem, room, enter, stay, setObject, titleOf, store, progressOf, workRoom, STEPS, MAKE } = ext.parts;

const LINKER = "wf_room_linker";
const TARGET = "~103";
const linkersOf = (record) => record.floor.filter(({ name }) => name === LINKER).map(({ id }) => id);
// The links of a copy that go to a room of the same project.
const linksBetween = (records) => {
  const known = new Set(records.flatMap(linkersOf));
  return records.reduce((sum, { links = {} }) => sum + Object.values(links).filter((target) => known.has(target)).length, 0);
};

const recordsOf = async (project) => (await Promise.all(project.rooms.map((id) => store.get("records", id)))).filter(Boolean);
// Builds rooms that link to each other, every one in a new room, and links them when all of them are there.
async function buildProject(project, options) {
  const records = await recordsOf(project);
  const builds = { ...project.builds };
  const linkers = {};
  const learn = (progress) => {
    for (const [old, now] of progress.ids) linkers[old] = now;
  };
  for (const record of records) {
    let progress = builds[record.id] && (await store.get("builds", builds[record.id]));
    if (!progress?.done) {
      progress ??= progressOf(record, { ...options, where: "new" });
      builds[record.id] = progress.id;
      await store.put("projects", { ...project, builds });
      const done = await run(`Building ${record.title}`, STEPS, (step) => workRoom(record, progress, { ...progress.options, linkers }, step));
      if (!done) return false;
    }
    const only = new Set(linkersOf(record));
    learn({ ids: progress.ids.filter(([old]) => only.has(old)) });
  }
  const open = await Promise.all(records.map(async (record) => ({ record, progress: await store.get("builds", builds[record.id]) })));
  await run(`Linking ${project.title}`, ["Links"], async (step) => {
    await step("Links", linksBetween(records));
    for (const { record, progress } of open) {
      const ids = new Map(progress.ids);
      const links = Object.entries(record.links ?? {}).filter(([old, target]) => linkers[target] && ids.has(Number(old)));
      if (!links.length) continue;
      if (room.id !== progress.room) await enter(progress.room);
      stay();
      for (const [old, target] of links) {
        if (!(await setObject(ids.get(Number(old)), TARGET, linkers[target], MAKE))) problem(titleOf(LINKER), "Could not be linked", record.title);
        tick();
      }
      ext.parts.leave();
    }
  });
  return true;
}

Object.assign(ext.parts, { linkersOf, linksBetween, recordsOf, buildProject });
