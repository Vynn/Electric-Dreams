// SPDX-License-Identifier: GPL-3.0-or-later
//
// ctx.on(object, signal, fn): connects to a GObject signal (or anything with connect()
// and disconnect()), and disconnects when the module stops. Returns a function that
// disconnects early.

/**
 * @param {object} ctx - the module's context
 * @param {object} kit - the core's tools (context.js)
 */
export function install(ctx, kit) {
    ctx.on = (object, signal, fn) => {
        if (!kit.alive)
            return () => {};
        const id = object.connect(signal, (...args) => kit.alive ? fn(...args) : undefined);
        const handle = kit.hold(() => object.disconnect(id));
        return () => kit.release(handle);
    };
}
