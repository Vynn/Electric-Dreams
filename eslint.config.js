// SPDX-License-Identifier: GPL-3.0-or-later
//
// ESLint with GNOME's own configuration, as GNOME Shell 50 and 51 use it
// (tools/eslint.config.js in their sources). Run: npm ci, then npx eslint .

import {defineConfig} from 'eslint/config';
import gnome from 'eslint-config-gnome';

export default defineConfig([
    gnome.configs.recommended,
    gnome.configs.jsdoc,
    {
        ignores: ['build/', 'node_modules/', 'private/', 'prototype/', 'design/'],
    }, {
        // The same rule choices as GNOME Shell's.
        rules: {
            camelcase: ['error', {
                properties: 'never',
            }],
            'consistent-return': 'error',
            'eqeqeq': ['error', 'smart'],
            'key-spacing': ['error', {
                mode: 'minimum',
                beforeColon: false,
                afterColon: true,
            }],
            'prefer-arrow-callback': 'error',
            'prefer-const': ['error', {
                destructuring: 'all',
            }],
            'jsdoc/require-param-description': 'off',
            'jsdoc/require-jsdoc': ['error', {
                exemptEmptyFunctions: true,
                publicOnly: {
                    esm: true,
                },
            }],
        },
    }, {
        // Code that runs inside GNOME Shell.
        files: ['extension/**', 'tests/shell/**', 'spikes/**'],
        languageOptions: {
            globals: {
                global: 'readonly',
            },
        },
    }, {
        files: ['tests/unit/**'],
        rules: {
            'jsdoc/require-jsdoc': 'off',
        },
    },
]);
