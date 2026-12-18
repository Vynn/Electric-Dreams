// SPDX-License-Identifier: GPL-3.0-or-later
//
// ctx.ease(actor, params): Shell's actor.ease(), through the host. Two differences:
// - It always animates. With GNOME's animations turned off, Shell's own ease() jumps
//   straight to the end; the saver slows down instead (ctx.motion), so it never stands
//   still on one picture.
// - Its onComplete and onStopped callbacks don't run once the module has stopped.
//
// Nothing is held here: the actors a module eases live under its layer, and the layer is
// destroyed when the module stops, which ends their transitions.

/**
 * @param {object} ctx - the module's context
 * @param {object} kit - the core's tools (context.js)
 */
export function install(ctx, kit) {
    ctx.ease = (actor, params) => {
        if (!kit.alive)
            return;
        const {onComplete, onStopped, ...rest} = params;
        kit.host.ease(actor, {
            ...rest,
            onComplete: onComplete && (() => {
                if (kit.alive)
                    onComplete();
            }),
            onStopped: onStopped && (finished => {
                if (kit.alive)
                    onStopped(finished);
            }),
        });
    };
}
