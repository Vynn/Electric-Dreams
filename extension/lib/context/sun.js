// SPDX-License-Identifier: GPL-3.0-or-later
//
// ctx.sun(fn): asks GNOME for today's sunrise and sunset, in hours from midnight, for a
//   module whose light follows the time of day (decision 10). Returns the usual times to
//   start with; if GNOME knows better, fn({sunrise, sunset}) follows a moment later.
//   Nothing waits for it. Only times come back, never a location.

// Used when GNOME hasn't worked them out: most often, Location Services are off.
export const USUAL_SUN = Object.freeze({sunrise: 6.75, sunset: 18.75});

// Shorter or longer days than these leave no room for dawn, day, dusk and night.
const SHORTEST_DAY = 3;
const LONGEST_DAY = 21;

/**
 * @param {number} sunrise - hours from midnight; GNOME gives -1 when it doesn't know
 * @param {number} sunset - the same
 * @returns {?object} {sunrise, sunset}, or null if they can't be used
 */
export function usableSun(sunrise, sunset) {
    const fine = Number.isFinite(sunrise) && Number.isFinite(sunset) &&
        sunrise > 0 && sunset < 24 &&
        sunset - sunrise >= SHORTEST_DAY && sunset - sunrise <= LONGEST_DAY;
    return fine ? {sunrise, sunset} : null;
}

/**
 * @param {object} ctx - the module's context
 * @param {object} kit - the core's tools (context.js)
 */
export function install(ctx, kit) {
    ctx.sun = fn => {
        if (!kit.alive)
            return USUAL_SUN;
        let handle = null;
        let answered = false;
        const cancel = kit.host.askSun((sunrise, sunset) => {
            answered = true;
            kit.forget(handle); // nothing left to cancel
            const sun = usableSun(sunrise, sunset);
            if (kit.alive && sun)
                fn(sun);
        });
        if (!answered)
            handle = kit.hold(cancel);
        return USUAL_SUN;
    };
}
