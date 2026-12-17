// SPDX-License-Identifier: GPL-3.0-or-later
//
// Idle and activity watches on Mutter's core idle monitor.
//
// Checked in Mutter's source at 50.0 and 51.0 (src/backends/meta-idle-monitor.c):
// - A plain idle watch pauses while an app holds a gnome-session idle inhibitor (a video
//   player, a presentation), so the saver doesn't start over them. Our own inhibitor
//   (inhibitor.js) pauses it too while the saver shows, which is harmless: it has
//   already fired.
// - An idle watch counts idle time from before it was added, and fires once per
//   transition into idle.
// - A user-active watch fires once on the next input, then Mutter removes it.

export class IdleWatcher {
    /**
     * @param {object} params
     * @param {number} params.delaySeconds - idle time before onIdle runs
     * @param {Function} params.onIdle - the user has been idle for delaySeconds
     * @param {Function} params.onActive - input arrived after watchForActivity()
     */
    constructor({delaySeconds, onIdle, onActive}) {
        this._monitor = global.backend.get_core_idle_monitor();
        this._onIdle = onIdle;
        this._onActive = onActive;
        this._idleId = 0;
        this._activeId = 0;
        this.setDelay(delaySeconds);
    }

    setDelay(seconds) {
        if (this._idleId)
            this._monitor.remove_watch(this._idleId);
        this._idleId = this._monitor.add_idle_watch(seconds * 1000, () => this._onIdle());
    }

    // Calls onActive once, on the next key press, click or pointer movement.
    watchForActivity() {
        if (this._activeId)
            return;
        this._activeId = this._monitor.add_user_active_watch(() => {
            this._activeId = 0; // Mutter has already removed the watch
            this._onActive();
        });
    }

    destroy() {
        if (this._idleId)
            this._monitor.remove_watch(this._idleId);
        if (this._activeId)
            this._monitor.remove_watch(this._activeId);
        this._idleId = 0;
        this._activeId = 0;
        this._monitor = null;
    }
}
