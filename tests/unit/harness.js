// SPDX-License-Identifier: GPL-3.0-or-later
//
// A very small test harness for plain gjs: test() collects, run.js runs, assert checks.
// Nothing to install.

export const tests = [];

/**
 * @param {string} name - what the test shows
 * @param {Function} fn - throws to fail
 */
export function test(name, fn) {
    tests.push({name, fn});
}

/**
 * @param {*} cond - must be truthy
 * @param {string} [message] - shown on failure
 */
export function ok(cond, message = 'expected a truthy value') {
    if (!cond)
        throw new Error(message);
}

/**
 * @param {*} actual - the value found
 * @param {*} expected - the value wanted (===)
 * @param {string} [message] - shown on failure
 */
export function equal(actual, expected, message = '') {
    if (actual !== expected)
        throw new Error(`${message ? `${message}: ` : ''}expected ${String(expected)}, got ${String(actual)}`);
}

/**
 * @param {*} actual - the value found
 * @param {*} expected - the value wanted, compared as JSON
 * @param {string} [message] - shown on failure
 */
export function same(actual, expected, message = '') {
    const a = JSON.stringify(actual);
    const b = JSON.stringify(expected);
    if (a !== b)
        throw new Error(`${message ? `${message}: ` : ''}expected ${b}, got ${a}`);
}

/**
 * @param {number} actual - the value found
 * @param {number} expected - the value wanted
 * @param {number} [within] - allowed difference
 * @param {string} [message] - shown on failure
 */
export function near(actual, expected, within = 1e-9, message = '') {
    if (!(Math.abs(actual - expected) <= within))
        throw new Error(`${message ? `${message}: ` : ''}expected ${expected} ± ${within}, got ${actual}`);
}

/**
 * @param {Function} fn - must throw
 * @param {RegExp} [pattern] - the error message must match
 */
export function throws(fn, pattern) {
    try {
        fn();
    } catch (e) {
        if (pattern && !pattern.test(e.message))
            throw new Error(`wrong error: ${e.message}`);
        return;
    }
    throw new Error('expected an error');
}
