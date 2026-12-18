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
// Checked in GNOME 50.0 and 51.0: St.BoxLayout's orientation property (51 removed
// `vertical`); St CSS font-weight, margins and radial background gradients; Clutter
// pivot-point, translation, scale and clip-to-allocation; GSettings
// org.gnome.desktop.interface clock-format.

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Graphene from 'gi://Graphene';
import St from 'gi://St';

import {timeText, faceFont, driftRange, drift, hueOf, inks} from './logic.js';

const FPS = 30;
const SLIDE_MS = 700;
const DATE_OPACITY = 230; // 90 %
const AMPM_OPACITY = 153; // 60 %
const BAR_OPACITY = 140; // 55 %
const COLON_DIM = 89; // the colon breathes between 35 % and 85 %
const COLON_BRIGHT = 217;
const DEFAULT_HUE = 30; // until the background shares a colour

export default {
    id: 'clock',
    kind: 'face',
    name: 'Clock',
    blurb: 'The time, drifting slowly so nothing burns in',

    start(ctx, surface) {
        // Everything it makes is under surface.actor, and every timer and signal goes
        // through ctx, so there is nothing to keep or stop here.
        new ClockFace(ctx, surface);
    },
};

class ClockFace {
    constructor(ctx, surface) {
        this._ctx = ctx;
        this._surface = surface;
        this._em = faceFont(surface.width, surface.height);
        this._hue = null;
        this._lastMinute = -1;
        this._digits = new Map(); // slot -> the digit label showing in it

        this._settings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._twelve = this._settings.get_string('clock-format') === '12h';
        ctx.on(this._settings, 'changed::clock-format', () => {
            this._twelve = this._settings.get_string('clock-format') === '12h';
            this._tick(false);
            this._measure();
        });

        this._build();
        this._tint(ctx.theme.get('accent'));
        ctx.theme.watch(values => this._tint(values.accent));

        this._tick(false);
        this._measure();
        ctx.frame((_dt, t) => this._drift(t), {fps: FPS});

        // Tick on the second.
        const ms = 1000 - Math.floor(GLib.DateTime.new_now_local().get_microsecond() / 1000);
        ctx.after(ms + 5, () => {
            this._tick(true);
            ctx.every(1000, () => this._tick(true));
        });
    }

    _build() {
        const em = this._em;
        const ctx = this._ctx;

        // The group drifts; it holds the shade and the face.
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
        const colonSlot = this._slot(0.32);
        this._colon = this._label(':');
        this._colon.translation_y = -0.06 * em;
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

        // The colon breathes, as in the prototype.
        this._colon.opacity = COLON_DIM;
        ctx.ease(this._colon, {
            opacity: COLON_BRIGHT,
            duration: 2000 / ctx.motion.speed,
            mode: Clutter.AnimationMode.EASE_IN_OUT_SINE,
            repeatCount: -1,
            autoReverse: true,
        });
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

    // Sets a group of digit slots to text; animated digits slide up and fade.
    _setDigits(box, text, animate) {
        const slots = box.get_children();
        if (slots.length !== text.length) {
            for (const slot of slots)
                this._digits.delete(slot);
            box.destroy_all_children();
            for (const ch of text) {
                const slot = this._slot(0.6);
                const digit = this._label(ch);
                this._digits.set(slot, digit);
                slot.add_child(digit);
                box.add_child(slot);
            }
            return;
        }
        [...text].forEach((ch, i) => {
            const slot = slots[i];
            const old = this._digits.get(slot);
            if (old.text === ch)
                return;
            const digit = this._label(ch);
            this._digits.set(slot, digit);
            slot.add_child(digit);
            if (!animate) {
                old.destroy();
                return;
            }
            // Reduced motion: a slower fade, no slide.
            const reduced = this._ctx.motion.reduced;
            const shift = reduced ? 0 : 0.6 * this._em;
            const duration = reduced ? SLIDE_MS * 2 : SLIDE_MS;
            const mode = Clutter.AnimationMode.EASE_OUT_QUART;
            digit.opacity = 0;
            digit.translation_y = shift;
            this._ctx.ease(digit, {opacity: 255, translation_y: 0, duration, mode});
            this._ctx.ease(old, {
                opacity: 0,
                translation_y: -shift,
                duration,
                mode,
                onComplete: () => old.destroy(),
            });
        });
    }

    _tick(animate) {
        const now = GLib.DateTime.new_now_local();
        const minute = now.get_minute();
        const text = timeText(now.get_hour(), minute, this._twelve);
        this._setDigits(this._hours, text.hours, animate);
        this._setDigits(this._minutes, text.minutes, animate);
        this._ampm.visible = this._twelve;
        this._ampm.text = this._twelve ? now.format('%p') : '';

        if (minute !== this._lastMinute) {
            this._lastMinute = minute;
            this._date.text = now.format('%A, %B %-d');
            // The hairline fills over the minute, from wherever the minute has got to.
            const into = now.get_second() + now.get_microsecond() / 1e6;
            this._bar.remove_all_transitions();
            this._bar.scale_x = into / 60;
            this._ctx.ease(this._bar, {
                scale_x: 1,
                duration: Math.max(1, (60 - into) * 1000),
                mode: Clutter.AnimationMode.LINEAR,
            });
            this._measure(); // 9:59 to 10:00 adds a digit
        }
    }

    // Centres the face, sizes the shade to it, and works out the drift range.
    _measure() {
        const [, , faceWidth, faceHeight] = this._face.get_preferred_size();
        const {width, height} = this._surface;
        this._face.set_position(0, 0);
        this._group.set_position(Math.round((width - faceWidth) / 2), Math.round((height - faceHeight) / 2));

        // The prototype's shade box: 150 % of the face's width, 190 % of its height.
        const shadeWidth = faceWidth * 1.5;
        const shadeHeight = faceHeight * 1.9;
        this._shade.set_size(shadeHeight, shadeHeight);
        this._shade.set_position(Math.round((faceWidth - shadeHeight) / 2), Math.round((faceHeight - shadeHeight) / 2));
        this._shade.scale_x = shadeWidth / shadeHeight;

        this._range = driftRange(width, height, faceWidth, faceHeight);
        this._drift(this._ctx.time());
    }

    _drift(t) {
        if (!this._range)
            return;
        const {x, y} = drift(t * this._ctx.motion.speed, this._range.ax, this._range.ay);
        this._group.translation_x = x;
        this._group.translation_y = y;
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
