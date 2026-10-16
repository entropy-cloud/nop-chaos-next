/**
 * CSS asset processing for extension builds.
 *
 * Shipped extension stylesheets are injected as plain `<link>` tags, so any
 * Tailwind directive (`@import 'tailwindcss'`, `@apply`, …) must be compiled
 * away before the file reaches `dist/`. A surviving `@import 'tailwindcss'`
 * makes the browser fetch `/extensions/<id>/assets/tailwindcss` (404) and
 * `@apply` declarations are dropped.
 *
 * The Tailwind toolchain is resolved lazily from the extension project, so
 * projects that do not use Tailwind need neither `postcss` nor
 * `@tailwindcss/postcss` installed.
 */

/** Any Tailwind directive that requires the PostCSS/Tailwind pipeline. */
const TAILWIND_DIRECTIVE =
  /@(import\s+['"]tailwindcss|tailwind\b|apply\b|config\b|source\b|plugin\b|reference\b|custom-variant\b|variant\b|theme\b|utility\b)/;

/**
 * Match on the comment-free source: comments legitimately mention the
 * directives (they explain why they are compiled away).
 *
 * @param {string} source
 * @returns {boolean}
 */
export function hasTailwindDirectives(source) {
  return TAILWIND_DIRECTIVE.test(source.replace(/\/\*[\s\S]*?\*\//g, ''));
}

/**
 * Compile a stylesheet through Tailwind/PostCSS when it carries Tailwind
 * directives; plain CSS is returned untouched.
 *
 * @param {string} filePath absolute path, used for `@config`/`@source`
 *   resolution and error messages
 * @param {string} source raw stylesheet content
 * @returns {Promise<string>} the content to ship
 */
export async function compileCssAsset(filePath, source) {
  if (!hasTailwindDirectives(source)) {
    return source;
  }

  let postcss;
  let tailwindcss;
  try {
    postcss = (await import('postcss')).default;
    tailwindcss = (await import('@tailwindcss/postcss')).default;
  } catch (cause) {
    throw new Error(
      `buildExtension: ${filePath} uses Tailwind directives but the project does not provide ` +
        '`postcss` and `@tailwindcss/postcss`. Add them as devDependencies, or ship plain CSS.',
      { cause },
    );
  }

  const processor = postcss([/** @type {any} */ (tailwindcss())]);
  const result = await processor.process(source, { from: filePath });
  const css = result.css;
  if (hasTailwindDirectives(css)) {
    throw new Error(
      `buildExtension: Tailwind directives survived compilation of ${filePath}. ` +
        'The shipped stylesheet must be plain CSS.',
    );
  }
  return css;
}
