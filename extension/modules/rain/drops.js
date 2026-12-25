// SPDX-License-Identifier: GPL-3.0-or-later
//
// The Rain's drops: a simulation in plain JavaScript, in units where the primary monitor
// is 800 high, stepped about 30 times a second. Nothing here draws; water.js shows what
// it holds. The same as the design study's (design/rain.html); a unit test runs both and
// compares them. One rain covers every monitor when the picture spans.
//
// It starts on dry glass (owner, 2026-12-21). Rain spatters, spreads and pulls back;
// drops that touch merge; heavy drops slip a little, then let go and run, leaving beads
// and a trail that fogs over; drops taken in or dried up leave clear spots. The budgets,
// measured on two 4K screens (2026-12-21): the most drops a monitor in the settings, and
// about 800 trail pieces and smudges.
//
// It reuses its lists instead of making new ones each step. GNOME Shell stops for a full
// garbage collection every 10 seconds, and what the first version left behind made that
// two to three times as long, a visible hitch (measured 2026-12-21).

import {SETTINGS} from './settings.js';

export const UNIT_H = 800;              // the primary monitor's height, in units
const TRAILS_KEPT = 760;         // trail pieces (one a straight stretch) and smudges a
// monitor: past this many the oldest fade out (TRAIL_FADE),
// so with those fading there are about 800 at most
const TRAIL_FADE = 2;            // seconds: a trail or smudge past the cap fades out
const RUNNERS_MOST = 20;         // runners a monitor, however strong the gust
export const SHAPES = 8;                // irregular shapes for clinging drops
export const TAPERS = 8;                // trail pieces: images narrowing by 8 ratios (water.js)
export const SETTLE = 0.16;             // seconds: a merged drop rounds up again
const GRID = 48;                 // units: the cells drops are looked up in
const SLIP_SPEED = 14;           // units a second: how fast a heavy clinging drop slips
const SPOT_LEAST = 1.5;          // units: smaller drops leave no spot (4 pixels on 4K)
const SPOT_AGE = 0.5;            // seconds: nor do drops that had only just landed
const SPOT_SHIFT = 0.4;          // radii: a merge pulling a drop further leaves its spot
export const TURNS = 8;                 // a spot's shape comes in this many turns (water.js)
const GUSTS = [[173, 0.55], [71, 0.3], [41, 0.15]];   // seconds a wave, and its share
const GUST_LAG = 10;             // seconds the runners follow the rain
const FULL = 0.9;                // past this share of the budget, rain lands on drops
const RUN_SLOW = 1.5;            // below this many times the running size, a merge slows a
// runner by its share of the water, and it may catch
const VEER_TIME = 0.12;          // seconds: a veer fades (most of it within a third of one)
const LONGEST = 2;               // past the widest, a drop grows longer, to this many times
const VEER_STEP = 0.5;           // units: a veering runner's trail starts a new piece this far
// sideways (0.5 is 1.35 pixels on a 4K screen)
const LONGEST_STEP = 1 / 24;     // seconds: a longer gap is made up in several steps
const LONGEST_GAP = 0.1;         // seconds: time past this is skipped (a stalled frame)

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = t => 0.5 - 0.5 * Math.cos(Math.PI * t);

/**
 * @param {object} params
 * @param {Function} params.random - from 0 to 1; ctx.random
 * @param {number} params.primaryHeight - the primary monitor's height, in logical pixels
 * @param {object} [params.settings] - as SETTINGS
 * @returns {object} the rain: see the end of this function
 */
export function makeRain({random, primaryHeight, settings = SETTINGS}) {
    const unit = primaryHeight / UNIT_H;   // logical pixels a unit
    // A drop's radius from its water, in units: it grows with the water up to the widest
    // (settings.widest times a new runner's), and past that the drop grows longer instead
    // (longOf(), a factor on its height), as a big drop on a pane does.
    const capMass = () => settings.runMass * settings.widest ** 2;
    const radiusOf = m => Math.sqrt(Math.min(m, capMass())) * 1.35 * settings.size;
    const longOf = m => Math.min(LONGEST, Math.sqrt(Math.max(1, m / capMass())));

    // Running speeds, in units a second, from the seconds a runner takes to cross a screen
    // (800 units): the slowest, and the critical speed. fastOf(): how fast a runner is, 0
    // to 1, for how long it looks and how often it leaves beads.
    const slowSpeed = () => UNIT_H / settings.slowCross;
    const critSpeed = () => UNIT_H / settings.critCross;
    const fastOf = vy => Math.sqrt(clamp(vy / (0.8 * critSpeed()), 0, 1));

    const sim = {
        drops: [], trails: [], slides: [], spots: [], monitors: [], area: 0, height: 0, time: 0,
        rainDue: 0, rainNow: 0, runnersNow: 0, phases: GUSTS.map(() => random()),
    };

    // How hard it rains at time t, from -1 (a lull) to 1 (a gust): slow waves that don't
    // repeat together. One rain for every monitor.
    const gustAt = t => GUSTS.reduce((a, [period, share], i) =>
        a + share * Math.sin(2 * Math.PI * (t / period + sim.phases[i])), 0);

    const within = (mon, x, y) => x >= mon.x && x < mon.x + mon.w && y >= mon.y && y < mon.y + mon.h;
    const monitorOf = (x, y) => sim.monitors.find(mon => within(mon, x, y));

    function addDrop(x, y, m) {
        const d = {
            x, y, m, age: 0, shape: Math.floor(random() * SHAPES), turn: random() * Math.PI * 2,
            stretch: 0.85 + random() * 0.3, running: false, vy: 0, vx: 0, py: y, stall: 0,
            sinceBead: 0, trail: null, slip: null, slide: null, squash: 0, axis: 0, squashAge: 1, dry: false, dead: false,
        };
        sim.drops.push(d);
        return d;
    }

    // How much a runner of mass m still slows and wavers: 1 below RUN_SLOW times the running
    // size, 0 from settings.crit times (critical speed), easing between.
    const slowing = m => 1 - clamp((m / settings.runMass - RUN_SLOW) / Math.max(settings.crit - RUN_SLOW, 0.01), 0, 1);

    // A runner's trail: one piece for each straight stretch of its path, each from y0
    // (cleared at time t0) down to y1 (cleared at t1), joined end to end. The trail grows
    // as the drop runs; where the drop veers, a new piece starts every VEER_STEP sideways.
    // It narrows once along its whole length, toward its older end, and the fog closes in
    // on all of it together (see trailNow()). w: half its width, in units, at the widest.
    // fading: when the cap began fading it out, if it has.
    function openTrail(d) {
        const s = slowing(d.m);
        d.trail = {
            pieces: [{x: d.x, y0: d.y, y1: d.y, t0: sim.time, t1: sim.time}],
            w: radiusOf(d.m) * settings.trailWidth * (1 + 0.25 * (1 - s)), open: true, fading: null,
        };
        sim.trails.push(d.trail);
    }
    function closeTrail(d) {
        if (d.trail)
            d.trail.open = false;
        d.trail = null;
    }
    const headOf = tr => tr.pieces[tr.pieces.length - 1];
    // Works out where a trail shows now, on the trail itself: `first`, the first of its
    // pieces the fog hasn't taken back whole (what was cleared longer than `back` seconds
    // ago), each piece's `top`, and `shows`, how much of its width is left (the fog closing
    // in from its sides, and the cap fading it out; 0 when nothing shows). Slides, too.
    function trailNow(tr, back = settings.fogReturn) {
        if (tr.at === sim.time)
            return tr;
        tr.at = sim.time;
        tr.first = tr.pieces.length;
        for (let i = tr.pieces.length - 1; i >= 0; i--) {
            const p = tr.pieces[i];
            const span = p.t1 - p.t0, late = sim.time - back - p.t0;
            const gone = clamp(span > 0 ? late / span : Number(late >= 0), 0, 1);
            if (gone >= 1)
                break;   // and so are the older ones
            p.top = p.y0 + (p.y1 - p.y0) * gone;
            tr.first = i;
        }
        const fade = tr.fading === null ? 1 : clamp(1 - (sim.time - tr.fading) / TRAIL_FADE, 0, 1);
        const left = Math.sqrt(clamp(1 - (sim.time - headOf(tr).t1) / back, 0, 1)) * fade;
        tr.shows = tr.first < tr.pieces.length ? left : 0;
        return tr;
    }

    // A heavy clinging drop slips: it slides a little way down, easing in and out, and rests
    // again. The streak it clears is a slide: made like a trail, a piece a slip, but drawn as
    // one sprite, from the top the fog has left to the drop. After a merge has moved the drop
    // off its streak, or once the fog has taken it all, the next slip starts a new one.
    function startSlip(d) {
        const far = settings.slipLen * 2 * radiusOf(d.m) * (0.6 + 0.8 * random());
        d.slip = {far, time: 0.25 + far / SLIP_SPEED, u: 0};
        if (!settings.smudge)
            return;
        const last = d.slide && headOf(d.slide);
        if (!last || d.slide.gone || Math.abs(d.x - last.x) > VEER_STEP || Math.abs(d.y - last.y1) > VEER_STEP) {
            d.slide = {pieces: [], w: 0, open: true, fading: null, gone: false};
            sim.slides.push(d.slide);
        }
        d.slide.pieces.push({x: d.x, y0: d.y, y1: d.y, t0: sim.time, t1: sim.time});
        d.slide.w = Math.max(d.slide.w, radiusOf(d.m) * settings.trailWidth);
    }
    function slip(d, dt) {
        const u = d.slip.u, head = d.slide && headOf(d.slide);
        // Pulled aside by a merge as it slips, it leaves the streak behind.
        if (head && (d.slide.gone || Math.abs(d.x - head.x) > VEER_STEP || Math.abs(d.y - head.y1) > VEER_STEP))
            d.slide = null;
        d.slip.u = Math.min(1, u + dt / d.slip.time);
        d.y += d.slip.far * (ease(d.slip.u) - ease(u));
        if (d.slide) {
            head.y1 = d.y;
            head.t1 = sim.time;
        }
        if (d.slip.u >= 1)
            d.slip = null;
    }

    // The clear spot a drop leaves where it was, in its own shape (in the nearest of TURNS
    // turns): when another takes it in, when it dries up, when it starts to run, and when a
    // merge pulls it aside. It also rounds off the end of a streak or trail there. The fog
    // closes in on it from its edges.
    function leaveSpot(d) {
        const r = radiusOf(d.m);
        if (!settings.smudge || r < SPOT_LEAST || d.age < SPOT_AGE)
            return;
        const turn = Math.round(d.turn / (2 * Math.PI) * TURNS) % TURNS;
        sim.spots.push({x: d.x, y: d.y, r, shape: d.shape, turn, t: sim.time, fading: null});
    }
    const spotNow = sp => Math.sqrt(clamp(1 - (sim.time - sp.t) / settings.smudgeFog, 0, 1)) *
  (sp.fading === null ? 1 : clamp(1 - (sim.time - sp.fading) / TRAIL_FADE, 0, 1));

    function startRun(d) {
        const mon = monitorOf(d.x, d.y);
        if (mon && mon.running >= sim.runnersNow)
            return false;   // it waits its turn
        if (mon)
            mon.running++;
        leaveSpot(d);
        d.slip = null;
        d.slide = null;   // its streak stays, and fogs over
        d.running = true;
        d.vy = 0;
        d.vx = 0;
        d.stall = 0;
        d.sinceBead = 0;
        openTrail(d);
        return true;
    }

    // A raindrop hits: one drop, and a few small ones splashed around it. On glass that is
    // nearly full (past FULL of its budget) it lands more and more often on a drop already
    // there, as on a real window, instead of making new drops that others must dry up for.
    function spatter() {
        let pick = random() * sim.area, mon = sim.monitors[0];
        for (const m of sim.monitors) {
            pick -= m.w * m.h;
            if (pick <= 0) {
                mon = m;
                break;
            }
        }
        const m = 2.5 + 24 * random() ** 2.2;
        const full = clamp((mon.here.length / settings.drops - FULL) / (1 - FULL), 0, 1);
        if (mon.here.length && random() < full) {
            const d = mon.here[Math.floor(random() * mon.here.length)];
            if (!d.dead && !d.dry) {
                d.m += m;
                d.squash = Math.min(0.55, d.squash + 0.2);
                d.squashAge = 0;
                knock(d, true);
                return;
            }
        }
        const x = mon.x + random() * mon.w, y = mon.y + random() * mon.h;
        addDrop(x, y, m);
        const r = radiusOf(m);
        const bits = Math.floor(random() * 4.5);
        for (let i = 0; i < bits; i++) {
            const a = random() * Math.PI * 2, dist = r * (1.4 + random() * 2.4);
            addDrop(x + Math.cos(a) * dist, y + Math.sin(a) * dist, 0.25 + random() * 1.6);
        }
    }

    // The knock: a fresh raindrop joining a heavy drop can set it off.
    function knock(d, hit) {
        const runM = settings.runMass;
        if (hit && !d.running && d.m > 0.7 * runM &&
      random() < settings.knock * (0.3 + 0.5 * clamp((d.m / runM - 0.7) / 0.6, 0, 1)))
            startRun(d);
    }

    // Drops by grid cell, for finding the ones that touch. The cells are kept, emptied.
    const cellKey = (i, j) => i * 100003 + j;
    const grid = new Map();
    function fillGrid() {
        grid.forEach(list => {
            list.length = 0;
        });
        for (const d of sim.drops) {
            const k = cellKey(Math.floor(d.x / GRID), Math.floor(d.y / GRID));
            const list = grid.get(k);
            if (list)
                list.push(d);
            else
                grid.set(k, [d]);
        }
    }

    // Takes out of a list, in place, what `keep` says no to; the rest stay in order.
    function weed(list, keep) {
        let n = 0;
        for (let i = 0; i < list.length; i++) {
            if (keep(list[i]))
                list[n++] = list[i];
        }
        list.length = n;
    }
    const alive = d => !d.dead;
    const wet = d => !d.dry;
    const faded = it => it.fading !== null && sim.time - it.fading >= TRAIL_FADE;
    const trailStays = tr => tr.open || (sim.time - headOf(tr).t1 < settings.fogReturn && !faded(tr));
    const slideStays = sl => !sl.gone;
    const spotStays = sp => sim.time - sp.t < settings.smudgeFog && !faded(sp);

    // One drop's own step: it dries, clings and slips, or runs.
    function move(d, dt) {
        const runM = settings.runMass;
        d.py = d.y;   // where it was: merge() looks for a runner along its whole step
        d.age += dt;
        d.squashAge += dt;
        if (d.dry) {   // drying up: it shrinks away in about a second
            d.m -= dt * Math.max(4, d.m * 3);
            if (d.m < 0.2)
                d.dead = true;
            return;
        }
        if (!d.running) {
            // A heavy drop slips a little now and then before it lets go, the heavier the
            // more often...
            if (d.slip)
                slip(d, dt);
            else if (random() < dt * settings.slips / 60 * clamp((d.m / runM - 0.6) / 0.4, 0, 1))
                startSlip(d);
            // ...and past the size, it has an ever higher chance of letting go.
            if (d.m > runM && random() < dt * 0.45 * (d.m / runM - 1) ** 1.3)
                startRun(d);
        }
        if (d.running) {
            // Down, faster the heavier it is, steeply toward its critical speed. Small ones
            // now and then catch on the glass for a moment; from RUN_SLOW they catch less, and
            // from settings.crit never. Only another drop it meets turns it: a veer toward that
            // drop (merge()), fading within a third of a second, then straight down again.
            // One a merge makes critical while it's caught lets go at once: it used to stay
            // caught, slowing almost to a stop for up to 0.75 seconds (2026-12-24).
            const s = slowing(d.m);
            if (s === 0)
                d.stall = 0;
            if (d.stall > 0) {
                d.stall -= dt;
                d.vy *= 0.5;
            } else {
                const e = clamp((d.m - 0.5 * runM) / (settings.crit * runM - 0.5 * runM), 0, 1);
                const top = slowSpeed() + (critSpeed() - slowSpeed()) * e * e;
                d.vy += (top - d.vy) * Math.min(1, dt * 3);
                if (random() < dt * 0.4 * s)
                    d.stall = 0.15 + random() * 0.6;
            }
            const dy = d.vy * dt;
            d.y += dy;
            if (d.vx) {
                d.x += d.vx * dt;
                d.vx *= Math.exp(-dt / VEER_TIME);
                if (Math.abs(d.vx) < 0.05)
                    d.vx = 0;
            }
            // It leaves small beads behind it, more when it's fast; at critical speed none,
            // as it sweeps its path clear...
            d.sinceBead += dy * s * settings.beads;
            if (d.sinceBead > (5 + random() * 8) / (0.6 + 0.8 * fastOf(d.vy))) {
                d.sinceBead = 0;
                const b = Math.min(d.m * 0.04, 1.4) + 0.15 * random();
                d.m -= b;
                const r = radiusOf(d.m);
                addDrop(d.x + (random() - 0.5) * r * 0.8, d.y - r * longOf(d.m) * 1.1, b);
            }
            // ...and its trail: a new piece every VEER_STEP it veers, joined to the last.
            if (!d.trail)
                openTrail(d);
            const tr = d.trail;
            let head = headOf(tr);
            if (Math.abs(d.x - head.x) > VEER_STEP) {
                head.y1 = d.y;
                head.t1 = sim.time;
                tr.pieces.push(head = {x: d.x, y0: d.y, y1: d.y, t0: sim.time, t1: sim.time});
            }
            head.y1 = d.y;
            head.t1 = sim.time;
            tr.w = Math.max(tr.w, radiusOf(d.m) * settings.trailWidth * (1 + 0.25 * (1 - s)));
            if (d.m < 0.45 * runM) {   // too small to go on: it clings again
                d.running = false;
                d.vy = 0;
                d.vx = 0;
                d.age = Math.min(d.age, 0.2);
                closeTrail(d);
            }
            if (d.y - radiusOf(d.m) * longOf(d.m) > sim.height) {
                d.dead = true;
                closeTrail(d);
            }
        }
    }

    function dryOut() {
        const runM = settings.runMass;
        // Within budget: the oldest small drops dry up first, then the oldest of any. Each
        // monitor keeps its clinging drops and its count of running ones for the next step.
        // A clinging drop on no monitor dries up at once. Splashes land past the edges, and
        // drops slip or stop below the bottom; on no budget, they used to stay for good, and
        // after 3 hours the step took twice as long (2026-12-24).
        for (const mon of sim.monitors) {
            mon.here.length = 0;
            mon.running = 0;
        }
        for (const d of sim.drops) {
            if (d.dead || d.dry)
                continue;
            const mon = monitorOf(d.x, d.y);
            if (!mon) {
                if (!d.running) {
                    d.dry = true;
                    leaveSpot(d);
                }
                continue;
            }
            if (d.running)
                mon.running++;
            else
                mon.here.push(d);
        }
        for (const mon of sim.monitors) {
            let over = mon.here.length + mon.running - settings.drops;
            for (const small of [true, false]) {
                for (const d of mon.here) {
                    if (over <= 0)
                        break;
                    if (d.dry || (small && d.m > runM * 0.25))
                        continue;
                    d.dry = true;
                    leaveSpot(d);
                    over--;
                }
            }
            weed(mon.here, wet);
        }
    }

    function fogOver() {
        // Trails fog over again: a trail goes once the fog has taken it all, and its pieces
        // as the fog takes each. Slides and spots the same, by their own time.
        for (const d of sim.drops) {
            if (d.dead)
                closeTrail(d);
        }
        const shift = (tr, back) => {
            while (tr.pieces.length > 1 && sim.time - back >= tr.pieces[0].t1)
                tr.pieces.shift();
        };
        weed(sim.trails, trailStays);
        for (const tr of sim.trails)
            shift(tr, settings.fogReturn);
        for (const sl of sim.slides) {
            sl.gone = sim.time - headOf(sl).t1 >= settings.smudgeFog || faded(sl);
            shift(sl, settings.smudgeFog);
        }
        weed(sim.slides, slideStays);
        weed(sim.spots, spotStays);

        // Past TRAILS_KEPT pieces and smudges on a monitor, the oldest fade out over TRAIL_FADE
        // seconds instead of vanishing: spots first, then slides, then finished trails. A trail
        // belongs to the monitor its head is on, or, once its runner has left the glass, the
        // one its top is on.
        const monitorOfTrail = tr => monitorOf(headOf(tr).x, headOf(tr).y1) ?? monitorOf(tr.pieces[0].x, tr.pieces[0].y0);
        const kinds = [[sim.spots, sp => monitorOf(sp.x, sp.y)], [sim.slides, monitorOfTrail], [sim.trails, monitorOfTrail]];
        const weight = (it, list) => list === sim.trails ? it.pieces.length : 1;
        for (const mon of sim.monitors)
            mon.pieces = 0;
        for (const [list, where] of kinds) {
            for (const it of list) {
                it.mon = where(it);
                if (it.mon && it.fading === null)
                    it.mon.pieces += weight(it, list);
            }
        }
        for (const mon of sim.monitors) {
            for (const [list] of kinds) {
                for (const it of list) {   // each oldest first
                    if (mon.pieces <= TRAILS_KEPT)
                        break;
                    if (it.mon !== mon || it.fading !== null || (list === sim.trails && it.open))
                        continue;
                    it.fading = sim.time;
                    mon.pieces -= weight(it, list);
                }
            }
        }
    }

    function step(dt) {
        sim.time += dt;

        // Rain falls at its rate per 800 × 800 units of screen, harder and softer as gusts
        // pass; how many drops may run follows it, a little later.
        sim.rainNow = settings.rain * (1 + settings.gusts * gustAt(sim.time));
        sim.runnersNow = Math.min(RUNNERS_MOST, Math.round(settings.runners * (1 + settings.gusts * gustAt(sim.time - GUST_LAG))));
        sim.rainDue += dt * sim.rainNow * sim.area / (UNIT_H * UNIT_H);
        for (; sim.rainDue >= 1; sim.rainDue--)
            spatter();

        for (const d of sim.drops) {
            if (!d.dead)
                move(d, dt);
        }
        fillGrid();
        merge();
        dryOut();
        fogOver();
        weed(sim.drops, alive);
    }

    // Drops that touch merge. A running drop takes in what it meets and runs on: a small
    // one slows by its share of the water and stretches; from RUN_SLOW times the running
    // size that fades, and from settings.crit it keeps its speed and takes in everything across
    // a wider band. Either way it veers toward the water it took in, by settings.veer, the more
    // the bigger that water's share, a critical one a quarter as much. Between clinging
    // ones the bigger takes the smaller, stretches toward it, then rounds up again. Rain
    // landing on a drop near its size can knock it loose. Drops are ellipses past the
    // widest (longOf()), and a runner is looked for along its whole step, so a fast one
    // can't pass a drop by. It looks in the grid's cells, from this step (moved drops are still
    // found, as the search covers the cells around, as far as the widest drops reach).
    function merge() {
        const reach = Math.max(1, Math.ceil((2.1 * radiusOf(Infinity) * LONGEST + critSpeed() * LONGEST_STEP) / GRID));
        for (const d of sim.drops) {
            if (d.dead)
                continue;
            const ci = Math.floor(d.x / GRID), cj = Math.floor(d.y / GRID);
            for (let i = -reach; i <= reach; i++) {
                for (let j = -reach; j <= reach; j++) {
                    const list = grid.get(cellKey(ci + i, cj + j));
                    if (!list)
                        continue;
                    for (const o of list) {
                        if (o === d || o.dead || d.dead)
                            continue;
                        const ra = radiusOf(d.m), rb = radiusOf(o.m);
                        const ya = d.running ? clamp(o.y, d.py, d.y) : d.y;
                        const yb = o.running ? clamp(ya, o.py, o.y) : o.y;
                        const dx = d.x - o.x, dy = ya - yb;
                        let sweep = 0;   // a wider band at speed
                        if (d.running || o.running)
                            sweep = 0.25 * (1 - slowing(d.running ? d.m : o.m));
                        if (Math.hypot(dx / (ra + rb), dy / (ra * longOf(d.m) + rb * longOf(o.m))) > 0.8 + sweep)
                            continue;
                        const dist = Math.hypot(dx, dy);
                        // A runner takes in what doesn't run; otherwise the bigger the smaller.
                        const first = d.running !== o.running ? d.running : d.m >= o.m;
                        const [keep, gone] = first ? [d, o] : [o, d];
                        const m = keep.m + gone.m;
                        const hit = Math.min(keep.age, gone.age) < 0.12 && Math.max(keep.age, gone.age) > 0.5;
                        // The one taken in leaves a clear spot, unless a runner's trail clears it anyway.
                        if (!gone.dry && (!keep.running || Math.abs(gone.x - keep.x) > radiusOf(keep.m) * settings.trailWidth))
                            leaveSpot(gone);
                        let pulse = 1;
                        if (keep.running) {
                            const s = slowing(m);   // by its size after the merge: a merge can make it critical
                            const most = settings.veer * 1.5 * radiusOf(m);
                            const side = clamp(settings.veer * 2 * (gone.x - keep.x) * Math.min(1, 3 * gone.m / m) * (0.25 + 0.75 * s),
                                -most, most);
                            keep.vx += side / VEER_TIME;   // it travels `side` in all as the veer fades
                            keep.vy *= 1 - s * (gone.m / m);
                            pulse = 0.5 * s;
                        } else {
                            if (dist * gone.m / m > SPOT_SHIFT * radiusOf(keep.m))
                                leaveSpot(keep);   // pulled aside
                            keep.x = (keep.x * keep.m + gone.x * gone.m) / m;
                            keep.y = (keep.y * keep.m + gone.y * gone.m) / m;
                        }
                        keep.axis = Math.atan2(gone.y - keep.y, gone.x - keep.x);
                        keep.squash = pulse * Math.min(0.55, (dist + rb) / Math.max(radiusOf(m), 0.5) * 0.35);
                        keep.squashAge = 0;
                        keep.m = m;
                        keep.dry = false;
                        if (gone.running)
                            closeTrail(gone);
                        gone.dead = true;
                        knock(keep, hit);
                    }
                }
            }
        }
    }

    let last = null;

    return {
        unit,
        sim,
        radiusOf, longOf, fastOf, headOf, trailNow, spotNow, step,

        // A monitor's place in the canvas, in logical pixels. Add them all before the first
        // advance(). Each keeps its clinging drops and how many drops run on it.
        addMonitor({x, y, width, height}) {
            const mon = {x: x / unit, y: y / unit, w: width / unit, h: height / unit, here: [], running: 0, pieces: 0};
            sim.monitors.push(mon);
            sim.area += mon.w * mon.h;
            sim.height = Math.max(sim.height, mon.y + mon.h);
        },

        // Brings the rain to time t, in seconds of motion. Every monitor's copy calls it with
        // the same times; only the first call for a new one does anything.
        advance(t) {
            const gap = last === null ? 0 : Math.min(t - last, LONGEST_GAP);
            last = Math.max(t, last ?? t);
            if (gap <= 0)
                return;
            const steps = Math.ceil(gap / LONGEST_STEP);
            for (let i = 0; i < steps; i++)
                step(gap / steps);
        },
    };
}
