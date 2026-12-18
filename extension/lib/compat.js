// SPDX-License-Identifier: GPL-3.0-or-later
//
// The differences between GNOME Shell 50 and 51, and only those. Each is chosen by
// checking whether an API exists, never by version number.
//
// Shaders (decision D6, option S1, 2026-12-18): no shader class works in both.
// - GNOME 50: Shell.GLSLEffect. Subclasses add their snippet in vfunc_build_pipeline()
//   with add_glsl_snippet(hook, declarations, code, replace); uniforms are set by
//   location (get_uniform_location, set_uniform_float).
// - GNOME 51: Shell.GLSLEffect is gone. Clutter.ShaderEffect was rebuilt on Cogl
//   snippets: subclasses return one from vfunc_get_static_snippet() (made once per
//   class, shared by its instances); uniforms are set by name (set_uniform_float). It
//   takes a uniform's size from the length of the values, so pass exactly that many.
// Both are what GNOME Shell's own js/ui/lightbox.js does on each version; Burn My
// Windows (src/Shader.js) does the same split. Checked in the 50.0 and 51.0 sources.

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';

const HAS_GLSL_EFFECT = Shell.GLSLEffect !== undefined;

// One registered class per shader, made the first time it's used and kept for the rest
// of the Shell session (GObject types can't be unregistered).
const classes = new Map();

function defineShaderClass(name, declarations, code) {
    const GTypeName = `ElectricDreams${name}Effect`;

    if (HAS_GLSL_EFFECT) {
        return GObject.registerClass({GTypeName}, class extends Shell.GLSLEffect {
            vfunc_build_pipeline() {
                this.add_glsl_snippet(Cogl.SnippetHook.FRAGMENT, declarations, code, true);
            }

            setUniform(uniform, values) {
                this._locations ??= new Map();
                let location = this._locations.get(uniform);
                if (location === undefined) {
                    location = this.get_uniform_location(uniform);
                    this._locations.set(uniform, location);
                }
                this.set_uniform_float(location, values.length, values);
            }
        });
    }

    return GObject.registerClass({GTypeName}, class extends Clutter.ShaderEffect {
        vfunc_get_static_snippet() {
            const snippet = Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, declarations, null);
            snippet.set_replace(code);
            return snippet;
        }

        setUniform(uniform, values) {
            this.set_uniform_float(uniform, values.length, values);
        }
    });
}

/**
 * A fragment shader effect for an actor, on GNOME 50 or 51. It replaces what the actor
 * draws: give the actor a plain background so it has something to replace.
 *
 * @param {string} name - one word, unique per shader, such as 'Aurora'
 * @param {string} declarations - GLSL uniforms and functions
 * @param {string} code - GLSL that sets cogl_color_out
 * @returns {Clutter.Effect} with setUniform(name, values) for float uniforms; call
 *   queue_repaint() after changing them
 */
export function createShaderEffect(name, declarations, code) {
    let Effect = classes.get(name);
    if (!Effect) {
        Effect = defineShaderClass(name, declarations, code);
        classes.set(name, Effect);
    }
    return new Effect();
}
