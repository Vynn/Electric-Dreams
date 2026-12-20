// SPDX-License-Identifier: GPL-3.0-or-later
//
// The Clock, a face: a large, light clock drifting slowly over the background, ported
// from the browser prototype. Each digit sits in a fixed-width slot, so nothing jitters
// when it changes; a changed digit slides up and fades. A hairline under the time fills
// over each minute. 12- or 24-hour follows GNOME's own clock setting.
//
// Settled in the design study (design/clock-over-aurora.html, 2026-12-18): a dark shade
// behind the face instead of the prototype's coloured glow, the tint taken from the
// background's colours, and the date at 90 % opacity (62 % in the prototype) so it
// stays at 4.5:1 or more over the Aurora.
//
// Spanning (design/spanning.html and decision 8, 2026-12-18): one Clock across all
// monitors, drifting in the largest area they fully cover, starting on the primary
// monitor, at one monitor's speed. Each monitor's copy builds the whole face and places
// it in the shared canvas, so it shows its own part, clipped at its edge. Per monitor,
// the area is the monitor and it starts at its centre.
//
// The face moves as one rigid piece, and every copy draws the same thing at the same
// moment (owner, 2026-12-18):
// - Only the group moves, by translation, in whole pixels (faceAt in logic.js).
// - The drift plan is worked out once per layout from the face's widest box, so a digit
//   changing never makes the path jump or change speed.
// - The copies share one plan and one measurement of the face (surface.shared), so a
//   monitor with different scaling can't measure the face a pixel differently.
// - The slides, the hairline and the colon are worked out each frame from the clock on
//   the wall and the shared time, not run as separate animations per copy, so a digit
//   crossing a seam stays in one piece.
// - Every copy draws the same moment: the frame time is shared (context/frame.js), and
//   the clock on the wall is read once for each frame time (_wallAt). A monitor that
//   refreshes later shows it up to one refresh later (owner saw a stutter at the seam
//   before this, 2026-12-19).
//
// Checked in GNOME 50.0 and 51.0: St.BoxLayout's orientation property (51 removed
// `vertical`); St CSS font-weight, margins and radial background gradients; Clutter
// pivot-point, translation, scale and clip-to-allocation; GSettings
// org.gnome.desktop.interface clock-format.

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Graphene from 'gi://Graphene';
import St from 'gi://St';

import {timeText, faceFont, driftPlan, faceAt, slideAt, colonOpacity, COLON_DIM, hueOf, inks} from './logic.js';

const FPS = 30; // the drift, the colon and the hairline
const SLIDE_FPS = 60; // while digits slide
const DATE_OPACITY = 230; // 90 %
const AMPM_OPACITY = 153; // 60 %
const BAR_OPACITY = 140; // 55 %
const DEFAULT_HUE = 30; // until the background shares a colour
const DIGIT_SLOT = 0.6; // em
const COLON_SLOT = 0.32; // em

const centreOf = r => ({x: r.x + r.width / 2, y: r.y + r.height / 2});

export default {
    id: 'clock',
    kind: 'face',
    name: 'Clock',
    blurb: 'The time, drifting slowly so nothing burns in',
    modes: ['per-monitor', 'span'],

    start(ctx, surface) {
        // Everything it makes is under surface.actor, and every frame callback and signal
        // goes through ctx, so there is nothing to keep or stop here.
        new ClockFace(ctx, surface);
    },
};

class ClockFace {
    constructor(ctx, surface) {
        this._ctx = ctx;
        this._surface = surface;
        this._shared = surface.shared ?? {};

        // Everything below is in canvas coordinates; this monitor shows the part of the
        // canvas at its place.
        this._place = {x: surface.canvas.x, y: surface.canvas.y};
        const own = {...this._place, width: surface.width, height: surface.height};
        const span = surface.mode === 'span';
        this._area = span ? surface.area : own;
        this._startAt = centreOf(span ? surface.primary : own);
        this._em = faceFont(this._area.width, this._area.height);

        this._hue = null;
        this._minute = null; // the minute showing, so a change is seen once
        this._slides = []; // {old, digit}: digits changing this minute

        this._settings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._twelve = this._settings.get_string('clock-format') === '12h';
        ctx.on(this._settings, 'changed::clock-format', () => {
            this._twelve = this._settings.get_string('clock-format') === '12h';
            this._minute = null; // shows the new format at once, without a slide
            this._frame(ctx.time());
        });

        this._build();
        this._tint(ctx.theme.get('accent'));
        ctx.theme.watch(values => this._tint(values.accent));

        this._frame(ctx.time());
        ctx.frame((_dt, t) => this._frame(t), {fps: () => this._slides.length ? SLIDE_FPS : FPS});
    }

    _build() {
        const em = this._em;

        // The group moves; it holds the shade and the face, which never move in it.
        this._group = new St.Widget();
        // A dark radial shade behind the face. St draws a radial gradient as a circle as
        // wide as the actor's shorter side, so it's square here and stretched by scale_x.
        this._shade = new St.Widget({
            style: 'background-gradient-direction: radial; ' +
                'background-gradient-start: rgba(0, 0, 0, 0.45); ' +
                'background-gradient-end: rgba(0, 0, 0, 0);',
            pivot_point: new Graphene.Point({x: 0.5, y: 0.5}),
        });
        this._faceStyle = `font-size: ${em}px; font-weight: 300;`;
        this._face = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style: this._faceStyle});
        this._group.add_child(this._shade);
        this._group.add_child(this._face);
        this._surface.actor.add_child(this._group);

        // Sizes and margins as in the prototype, where each is in its own element's font
        // size (the am/pm's 0.9em is 0.144em of the face); here in pixels.
        const row = new St.BoxLayout({x_align: Clutter.ActorAlign.CENTER});
        this._hours = new St.BoxLayout();
        this._minutes = new St.BoxLayout();
        const colonSlot = this._slot(COLON_SLOT);
        this._colon = this._label(':');
        this._colon.translation_y = Math.round(-0.06 * em);
        this._colon.opacity = COLON_DIM;
        colonSlot.add_child(this._colon);
        this._ampm = this._label('', `font-size: ${Math.round(0.16 * em)}px; font-weight: 400; ` +
            `margin-top: ${Math.round(0.144 * em)}px; margin-left: ${Math.round(0.056 * em)}px;`);
        this._ampm.y_align = Clutter.ActorAlign.START;
        this._ampm.opacity = AMPM_OPACITY;
        row.add_child(this._hours);
        row.add_child(colonSlot);
        row.add_child(this._minutes);
        row.add_child(this._ampm);
        this._face.add_child(row);

        const barHeight = Math.max(1, Math.round(0.012 * em));
        this._track = new St.Widget({
            layout_manager: new Clutter.BinLayout(),
            height: barHeight,
            style: `margin-top: ${Math.round(0.08 * em)}px;`,
        });
        this._bar = new St.Widget({
            x_expand: true,
            height: barHeight,
            opacity: BAR_OPACITY,
            pivot_point: new Graphene.Point({x: 0, y: 0.5}),
            scale_x: 0,
        });
        this._track.add_child(this._bar);
        this._face.add_child(this._track);

        this._date = this._label('', `font-size: ${Math.round(0.11 * em)}px; font-weight: 400; ` +
            `margin-top: ${Math.round(0.11 * em)}px;`);
        this._date.x_align = Clutter.ActorAlign.CENTER;
        this._date.opacity = DATE_OPACITY;
        this._face.add_child(this._date);
    }

    _label(text, style = '') {
        return new St.Label({
            text,
            style,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });
    }

    // A fixed-width box, width in em, that clips what slides through it.
    _slot(width) {
        return new St.Widget({
            layout_manager: new Clutter.BinLayout(),
            width: Math.round(width * this._em),
            height: this._em,
            clip_to_allocation: true,
        });
    }

    // The clock on the wall, read once for each shared frame time, so every copy shows
    // the same minute, slide and hairline at the same moment.
    _wallAt(t) {
        const wall = this._shared.wall ??= {time: null, now: null};
        if (wall.time !== t) {
            wall.time = t;
            wall.now = GLib.DateTime.new_now_local();
        }
        return wall.now;
    }

    // Draws the face for time t (ctx.time()): 30 times a second, 60 while digits slide.
    _frame(t) {
        const now = this._wallAt(t);
        const msIntoMinute = now.get_second() * 1000 + Math.floor(now.get_microsecond() / 1000);
        const minute = now.get_hour() * 60 + now.get_minute();
        if (minute !== this._minute) {
            // A changed digit slides; at the first showing it doesn't, and a change seen
            // late (after a stall) finishes at once.
            const animate = this._minute !== null;
            this._minute = minute;
            this._show(now, animate);
        }

        const speed = this._ctx.motion.speed;
        this._slideStep(msIntoMinute);
        this._colon.opacity = colonOpacity(t * speed);
        this._bar.scale_x = msIntoMinute / 60000;

        const at = faceAt(this._plan, t * speed);
        this._group.translation_x = at.x - this._place.x;
        this._group.translation_y = at.y - this._place.y;
    }

    // The time, date and am/pm for this minute; then the face's size and the plan.
    _show(now, animate) {
        this._finishSlides();
        const text = timeText(now.get_hour(), now.get_minute(), this._twelve);
        this._setDigits(this._hours, text.hours, animate);
        this._setDigits(this._minutes, text.minutes, animate);
        this._ampm.visible = this._twelve;
        this._ampm.text = this._twelve ? now.format('%p') : '';
        this._date.text = now.format('%A, %B %-d');
        this._measure(text);
    }

    // Sets a group of digit slots to text. An animated change keeps the old digit until
    // its slide is done (_slideStep).
    _setDigits(box, text, animate) {
        const slots = box.get_children();
        if (slots.length !== text.length) {
            // 9:59 to 10:00 on a 12-hour clock: a new slot, no slide.
            box.destroy_all_children();
            for (const ch of text) {
                const slot = this._slot(DIGIT_SLOT);
                slot.add_child(this._label(ch));
                box.add_child(slot);
            }
            return;
        }
        [...text].forEach((ch, i) => {
            const slot = slots[i];
            const old = slot.get_last_child();
            if (old.text === ch)
                return;
            const digit = this._label(ch);
            slot.add_child(digit);
            if (!animate) {
                old.destroy();
                return;
            }
            digit.opacity = 0;
            this._slides.push({old, digit});
        });
    }

    _slideStep(msIntoMinute) {
        if (!this._slides.length)
            return;
        const s = slideAt(msIntoMinute, this._em, this._ctx.motion.reduced);
        for (const {old, digit} of this._slides) {
            digit.opacity = s.inOpacity;
            digit.translation_y = s.inY;
            old.opacity = s.outOpacity;
            old.translation_y = s.outY;
        }
        if (s.done)
            this._finishSlides();
    }

    _finishSlides() {
        for (const {old, digit} of this._slides) {
            old.destroy();
            digit.opacity = 255;
            digit.translation_y = 0;
        }
        this._slides = [];
    }

    // The face's size and the drift plan, shared by every copy of this Clock. The first
    // copy to see a text measures it; the others use that, so all of them lay the face
    // out at the same size even where monitors scale differently. The plan comes from the
    // face's widest box (two-digit hours), so it stays put when 9:59 becomes 10:00. Keys
    // hold the font size and the area, so per-monitor copies, which differ, don't mix.
    _measure(text) {
        const shared = this._shared;
        const a = this._area;
        const where = `${this._em} ${a.x},${a.y},${a.width}x${a.height}`;

        shared.sizes ??= new Map();
        const key = `${where} ${text.hours}:${text.minutes} ${this._ampm.text} ${this._date.text}`;
        let size = shared.sizes.get(key);
        if (!size) {
            this._face.set_size(-1, -1); // back to its natural size, to measure it
            const [, , width, height] = this._face.get_preferred_size();
            size = [Math.ceil(width), Math.ceil(height)];
            shared.sizes.set(key, size);
        }
        const [faceWidth, faceHeight] = size;
        this._face.set_size(faceWidth, faceHeight);

        shared.plans ??= new Map();
        const planKey = `${where} ${this._twelve}`;
        let plan = shared.plans.get(planKey);
        if (!plan) {
            const missing = Math.max(0, 2 - text.hours.length) * Math.round(DIGIT_SLOT * this._em);
            plan = driftPlan(this._area, faceWidth + missing, faceHeight, this._startAt);
            shared.plans.set(planKey, plan);
        }
        this._plan = plan;

        // The face sits in the middle of the plan's box, the shade in the middle of the
        // face: the prototype's shade box, 150 % of the face's width and 190 % of its
        // height.
        this._face.set_position(Math.round((plan.width - faceWidth) / 2), 0);
        const shadeWidth = faceWidth * 1.5;
        const shadeHeight = faceHeight * 1.9;
        this._shade.set_size(shadeHeight, shadeHeight);
        this._shade.set_position(
            Math.round(this._face.x + (faceWidth - shadeHeight) / 2),
            Math.round((faceHeight - shadeHeight) / 2));
        this._shade.scale_x = shadeWidth / shadeHeight;
    }

    // Colours follow the background's accent hue; restyled only when it has moved.
    _tint(accent) {
        const hue = accent ? hueOf(accent) : DEFAULT_HUE;
        if (this._hue !== null && Math.abs(hue - this._hue) < 0.5)
            return;
        this._hue = hue;
        const {ink, track} = inks(hue);
        this._face.set_style(`${this._faceStyle} color: ${ink};`);
        this._track.set_style(`margin-top: ${Math.round(0.08 * this._em)}px; background-color: ${track};`);
        this._bar.set_style(`background-color: ${ink};`);
    }
}
