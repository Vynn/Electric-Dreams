// SPDX-License-Identifier: GPL-3.0-or-later
//
// ctx.after(ms, fn) and ctx.every(ms, fn): one-shot and repeating timers (GLib main-loop
// sources in Shell). Each returns a function that cancels it early.

/**
 * @param {object} ctx - the module's context
 * @param {object} kit - the core's tools (context.js)
 */
export function install(ctx, kit) {
    ctx.after = (ms, fn) => {
        if (!kit.alive)
            return () => {};
        let handle = null;
        const id = kit.host.timeout(ms, () => {
            kit.forget(handle); // the source has removed itself
            if (kit.alive)
                fn();
        }, false);
        handle = kit.hold(() => kit.host.clearTimeout(id));
        return () => kit.release(handle);
    };

    ctx.every = (ms, fn) => {
        if (!kit.alive)
            return () => {};
        const id = kit.host.timeout(ms, () => {
            if (kit.alive)
                fn();
        }, true);
        const handle = kit.hold(() => kit.host.clearTimeout(id));
        return () => kit.release(handle);
    };
}
