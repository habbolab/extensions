const ext = oc.extension();

// The trax sounds of the hotel: nine in every sound set, loaded from where the client loads them.
const PACKS = [...Array.from({ length: 72 }, (_, at) => at + 1), 80, 81];
const PER_PACK = 9;
const EXTRA = { 80: 737, 81: 746 };
const sampleId = (pack, pad) => (EXTRA[pack] ?? (pack - 1) * PER_PACK + 1) + pad - 1;
function placeOf(id) {
  const pack = PACKS.find((each) => id >= sampleId(each, 1) && id <= sampleId(each, PER_PACK));
  return pack ? [pack, id - sampleId(pack, 1) + 1] : [0, 0];
}

const furniOf = (pack) => ext.game.engine?.sessionDataManager?.getFloorItemDataByName(`sound_set_${pack}`, 0);
const packName = (pack) => furniOf(pack)?.localizedName || `Sound set ${pack}`;
const sampleName = (id) => {
  const [pack, pad] = placeOf(id);
  return `${packName(pack)} #${pad}`;
};

function address(id) {
  const settings = ext.game.engine.configuration;
  const path = settings.getProperty("flash.dynamic.download.url") + settings.getProperty("flash.dynamic.download.samples.template");
  return path.replace("%typeid%", id).replace(/^\/\//, "https://");
}

const loading = new Map();
const loaded = new Map();
function load(id, context) {
  if (!loading.has(id)) {
    const fetched = fetch(address(id)).then(async (answer) => {
      if (!answer.ok) throw new Error(`sound ${id} answered ${answer.status}`);
      const buffer = await context.decodeAudioData(await answer.arrayBuffer());
      loaded.set(id, buffer);
      return buffer;
    });
    loading.set(id, fetched);
    fetched.catch(() => loading.delete(id));
  }
  return loading.get(id);
}

ext.parts = { ...ext.parts, PACKS, PER_PACK, sampleId, placeOf, furniOf, packName, sampleName, load, loaded };
