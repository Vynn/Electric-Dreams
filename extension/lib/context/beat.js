// SPDX-License-Identifier: GPL-3.0-or-later
//
// The beat: when the modules step. One beat serves a whole scene, every copy of every
// module (context/frame.js). Between steps Shell is left alone. For a step, a timer wakes
// it, the beat asks for one frame (host.beforeFrame), and steps at its start, so Shell
// draws the step in that same frame.
//
// Why not every frame: until 0.4.0 each copy ran a Clutter timeline. In GNOME 50, a
// timeline whose frames draw nothing makes Shell start the next update at once, over and
// over (Mutter 50's clutter-frame-clock.c: after an idle spell should_update_now() says
// "now", and a frame that draws nothing leaves it idle). On two 4K screens at 120 Hz that
// was about 45,000 updates a second per monitor and a whole core (measured in the owner's
// session, 2026-12-22, spikes/ticks). Mutter 51 throttles timelines
// (clutter_frame_clock_schedule_update_throttled); the beat is cheaper on both.
//
// Even steps. A frame asked for after an idle spell is drawn at once and shown at the
// monitor's next refresh. To keep steps the same number of refreshes apart, the beat
// lines its wakes up with Mutter's own timing:
// - Steps come every N refreshes of the lead monitor, the fastest one: N is the refresh
//   rate over the steps wanted a second, rounded, at least 1. At 120 Hz and 30 steps a
//   second that is every 4 refreshes, exactly 30 a second. The modules move by time, not
//   by step, so a rate that doesn't divide evenly only changes how often they step.
// - Once a step's update on the lead monitor ends, its frame is on its way to the screen.
//   An update asked for then (host.requestUpdate, which draws nothing) is one Mutter
//   schedules itself: at its own estimate of how long an update takes before a refresh
//   (calculate_next_update_time_us, 50.0 to 51.0). When that update ends
//   (host.watchUpdates), the beat has Mutter's timing within a refresh.
// - Mutter schedules that update for the first refresh it can still make. When the step's
//   own update ran longer than a refresh, that is a refresh later than the one after the
//   step's. So the beat takes only the timing from it and counts the refreshes from the
//   step: the next step wakes at that update's time plus whole refreshes, nearest to N
//   refreshes after the step's wake. Counting from the update instead put the Rain's steps
//   5 refreshes apart, not 4 (owner's session, 2026-12-22, spikes/ticks).
// - When Mutter's time for that update has already passed, it runs it at once, and its
//   time says nothing. That happens when its estimate is longer than 1.875 refreshes
//   (calculate_next_update_time_us), and always without a refresh signal, as in a
//   headless Shell. The beat then wakes N refreshes after the step's wake, keeping the
//   timing it had.
// - Without that (no updates seen on any monitor), it keeps time from its last wake.
// GJS can't read when a frame reached the screen in GNOME 50, which is why the beat goes
// by updates (see lib/host.js). Other monitors show each step at their own next refresh,
// as they did before.

// How long the lead monitor may have no updates while others do before another leads (it
// was unplugged, or has nothing to show).
const LEAD_GONE = 1;

// An update that ends sooner than this after it was asked for ran at once (in seconds; a
// quarter of a refresh at most). Mistaking a scheduled one for it costs nothing: the step's
// wake was on Mutter's timing too.
const AT_ONCE = 0.002;

export class Beat {
    /**
     * @param {object} host - now(), timeout(), clearTimeout(), beforeFrame(),
     *   requestUpdate(), watchUpdates()
     * @param {object} params
     * @param {Function} params.rate - steps wanted a second, asked before every wait;
     *   Infinity steps on every refresh
     * @param {Function} params.step - called at the start of a frame
     */
    constructor(host, {rate, step}) {
        this._host = host;
        this._rate = rate;
        this._step = step;
        this._running = false;
        this._timer = 0;
        this._probeTimer = 0;
        this._cancelFrame = null;
        this._cancelProbe = null;
        this._unwatch = null;
        this._lead = null; // the lead monitor's key, only compared
        this._leadSeen = 0; // when it last had an update
        this._interval = 1 / 60; // the lead monitor's refresh interval, until known
        this._lastWake = null;
        this._stepWake = null; // the wake of the last step
        this._probeAt = 0; // when the update after it was asked for
        // 'wait' for the timer, 'drawn' once a step ran, until the lead monitor's update
        // ends; 'probing' until the update asked for after it ends.
        this._phase = 'wait';
    }

    start() {
        if (this._running)
            return;
        this._running = true;
        this._unwatch = this._host.watchUpdates(update => this._updated(update));
        this._wakeAt(this._host.now());
    }

    stop() {
        if (!this._running)
            return;
        this._running = false;
        this._clearTimers();
        this._cancelFrame?.();
        this._cancelProbe?.();
        this._cancelFrame = this._cancelProbe = null;
        this._unwatch();
        this._unwatch = null;
        this._lead = null;
        this._lastWake = null;
        this._stepWake = null;
        this._phase = 'wait';
    }

    // Refreshes a step: the refresh rate over the steps wanted, rounded, at least 1.
    _refreshesPerStep() {
        const wanted = this._rate();
        if (!(wanted > 0) || wanted === Infinity)
            return 1;
        return Math.max(1, Math.round(1 / (this._interval * wanted)));
    }

    // Wakes at the given time (or at once if it has passed) and asks for a frame to step in.
    // Timers count whole milliseconds; the nearest one keeps the wake within half of one
    // of Mutter's own time, and Mutter's estimate leaves room for that.
    _wakeAt(time) {
        this._clearTimers();
        const now = this._host.now();
        this._lastWake = time;
        this._timer = this._host.timeout(Math.max(0, Math.round((time - now) * 1000)), () => {
            this._timer = 0;
            this._phase = 'wait';
            this._cancelFrame ??= this._host.beforeFrame(() => this._frame());
        });
    }

    _frame() {
        this._cancelFrame = null;
        if (!this._running)
            return;
        this._phase = 'drawn';
        // After a stall of more than a step, counts from now, not from the wake it missed.
        const now = this._host.now();
        if (this._lastWake < now - this._refreshesPerStep() * this._interval)
            this._lastWake = now;
        this._stepWake = this._lastWake;
        try {
            this._step();
        } catch (e) {
            console.error(`Electric Dreams: a step failed: ${e}`);
        }
        if (!this._running) // the step stopped it (the last module stopped)
            return;
        // Until the lead monitor tells better: a step after this one.
        this._wakeAt(this._stepWake + this._refreshesPerStep() * this._interval);
    }

    // An update ended on some monitor.
    _updated({key, at, interval}) {
        if (!(interval > 0))
            return;
        const faster = this._lead === null || interval < this._interval - 1e-6;
        const gone = key !== this._lead && at - this._leadSeen > LEAD_GONE;
        if (faster || gone) {
            this._lead = key;
            this._interval = interval;
        }
        if (key !== this._lead)
            return;
        this._leadSeen = at;
        this._interval = interval;

        if (this._phase === 'drawn') {
            // The step's update on the lead monitor: its frame is on the way.
            if (this._refreshesPerStep() === 1) {
                // Every refresh: the next frame asked for now is the next refresh's.
                this._wakeAt(at);
                return;
            }
            this._phase = 'probing';
            this._probeTimer = this._host.timeout(0, () => {
                this._probeTimer = 0;
                this._cancelProbe?.();
                this._probeAt = this._host.now();
                this._cancelProbe = this._host.requestUpdate();
            });
        } else if (this._phase === 'probing' && this._cancelProbe) {
            // Mutter's own time to start a frame for some refresh: the next one, or a later
            // one after a long step. Whole refreshes from it, nearest to N after the step.
            this._phase = 'wait';
            this._cancelProbe(); // nothing if it has run, as it usually has by now
            this._cancelProbe = null;
            const target = this._stepWake + this._refreshesPerStep() * this._interval;
            if (at - this._probeAt < Math.min(AT_ONCE, this._interval / 4)) {
                this._wakeAt(target); // ran at once: no timing in it
                return;
            }
            const refreshes = Math.max(0, Math.round((target - at) / this._interval));
            this._wakeAt(at + refreshes * this._interval);
        }
    }

    _clearTimers() {
        if (this._timer)
            this._host.clearTimeout(this._timer);
        if (this._probeTimer)
            this._host.clearTimeout(this._probeTimer);
        this._timer = this._probeTimer = 0;
    }
}
