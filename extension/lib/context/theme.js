// SPDX-License-Identifier: GPL-3.0-or-later
//
// ctx.theme: values shared between the layers of the scene (see theme.js).
//   get(key)      the current value
//   set(values)   share new values (a background, usually)
//   watch(fn)     fn(values) after every set(); stops when the module stops. Returns a
//                 function that stops it early.

/**
 * @param {object} ctx - the module's context
 * @param {object} kit - the core's tools (context.js)
 */
export function install(ctx, kit) {
    ctx.theme = {
        get: key => kit.theme.get(key),
        set: values => {
            if (kit.alive)
                kit.theme.set(values);
        },
        watch: fn => {
            if (!kit.alive)
                return () => {};
            const unwatch = kit.theme.watch(values => {
                if (kit.alive)
                    fn(values);
            });
            const handle = kit.hold(unwatch);
            return () => kit.release(handle);
        },
    };
}
