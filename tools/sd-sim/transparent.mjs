// Transparent backgrounds against the stand-in Music Assistant (fake-ma.mjs, invented music): which
// keys and dials let the background through and which keep theirs. No real playback. Writes
// <outDir>/transparent/ (snapshots, SVGs).
//   node tools/sd-sim/transparent.mjs [outDir]
import fs from "node:fs";
import path from "node:path";
import { startFakeMa } from "./fake-ma.mjs";
import { startSim } from "./sim.mjs";

const NS = `deckbus-sim-${process.pid}`;
process.env.DECKBUS_NAMESPACE = NS; // away from the real deck's plugins
const out = path.resolve(process.argv[2] ?? "sim-out", "transparent");
const results = [];
const check = (name, ok, detail = "") => {
    results.push(ok);
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};
const ma = await startFakeMa({ port: 8197 });
const sim = await startSim({ language: "de", globalSettings: { maUrl: ma.url, maToken: "sim", activePlayerId: "living" } });
try {
    const key = (action, settings, column, row) => sim.add(action, settings, { column, row });
    const plain = {
        next: key("playback-control-key", { command: "next" }, 0, 0),
        shuffle: key("playback-control-key", { command: "shuffle" }, 1, 0),
        like: key("like-key", {}, 2, 0),
        mute: key("volume-key", { command: "mute" }, 3, 0),
        sleep: key("sleep-timer-key", {}, 0, 1),
    };
    const filled = { cover: key("play-pause-key", {}, 1, 1) };
    const dial = (action, settings, column) => sim.add(action, { stripBackground: "transparent", ...settings }, { column, controller: "Encoder" });
    const open = { volume: dial("volume-dial", { panoramaMember: false }, 0), group: dial("group-volume-dial", { panoramaMember: false }, 1), pie: dial("group-volume-dial", { gauge: "pie", panoramaMember: false }, 2) };
    const closed = { black: dial("group-volume-dial", { stripBackground: "black", panoramaMember: false }, 3) };
    await sim.sleep(4000);

    const decode = (uri) => Buffer.from(String(uri).split(",")[1], "base64").toString();
    const svg = (id) => decode(sim.state.slots.get(id).image);
    const strip = (id) => decode(sim.state.slots.get(id).feedback["full-canvas"]);
    const all = (o, fn) => Object.values(o).every(fn);
    const list = (o, fn) => Object.entries(o).map(([n, id]) => `${n} ${fn(id)}`).join(", ");
    const shadow = (id) => svg(id).includes("key-shadow");
    const dark = (id) => /<rect width="200" height="100" fill="#[0-9a-f]+"\/>/.test(strip(id));
    check("keys are black by default", !Object.values({ ...plain, ...filled }).some(shadow), list(plain, shadow));
    sim.setGlobalSettings({ ...sim.state.globalSettings, keyBackground: "transparent" });
    await sim.sleep(500);
    check("transparent: the plain keys lose their ground and get a shadow", all(plain, shadow), list(plain, shadow));
    check("keys filled with a cover or a colour stay", !Object.values(filled).some(shadow), list(filled, shadow));
    check("the chosen dials have no ground, the others keep it", !Object.values(open).some(dark) && all(closed, dark), list({ ...open, ...closed }, dark));
    check("the open dials have a soft shadow instead", Object.values(open).every((id) => strip(id).includes("strip-shadow")) && !strip(closed.black).includes("strip-shadow"));
    await sim.snapshot(out, "01-transparent");
    fs.mkdirSync(path.join(out, "svg"), { recursive: true });
    for (const [n, id] of Object.entries({ ...plain, ...filled })) fs.writeFileSync(path.join(out, "svg", `key-${n}.svg`), svg(id));
    for (const [n, id] of Object.entries({ ...open, ...closed })) fs.writeFileSync(path.join(out, "svg", `dial-${n}.svg`), strip(id));
    for (const id of Object.values(open)) sim.setSettings(id, { ...sim.state.slots.get(id).settings, panorama: { effect: "particles", settings: {}, stamp: Date.now() }, panoramaMember: true });
    await sim.sleep(1500);
    check("in a Panorama the effect runs over the open background", Object.values(open).every((id) => strip(id).includes("clip-path=") && !dark(id) && !strip(id).includes("strip-shadow")));
    for (const [n, id] of Object.entries(open)) fs.writeFileSync(path.join(out, "svg", `fx-${n}.svg`), strip(id));
    sim.setGlobalSettings({ ...sim.state.globalSettings, keyBackground: "black" });
    await sim.sleep(500);
    check("and black again", !Object.values(plain).some(shadow), list(plain, shadow));
} catch (e) {
    check(String(e?.stack ?? e), false);
} finally {
    await sim.stop();
    await ma.stop();
}
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
