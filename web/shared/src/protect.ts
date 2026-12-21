// Build-only protection for the MEDLINK sites: scrambles our own code, stamps a copyright notice on every
// script and prints the notice in the browser's developer console. It changes nothing in development.
//
// The options avoid everything that needs eval or new Function (self-defending, debug protection, the
// "global this" helper), because each site's Content-Security-Policy allows scripts from the site only.
import JavaScriptObfuscator from 'javascript-obfuscator';
import type { Plugin } from 'vite';

const Owner = 'KHATIB TECHNICAL SOLUTIONS';

export const Banner =
  `/*! MEDLINK — © ${new Date().getFullYear()} ${Owner}. All rights reserved.\n` +
  ` * Copying, modifying, reverse-engineering or redistributing this code without written permission is prohibited.\n` +
  ` * جميع الحقوق محفوظة لشركة KHATIB TECHNICAL SOLUTIONS. يُمنع نسخ هذا الكود أو تعديله أو إعادة استخدامه دون إذن خطي. */\n`;

// Shown once in the developer console when the page loads.
const ConsoleNotice =
  `console.log("%cMEDLINK","color:#1b2042;font:700 28px system-ui,sans-serif");` +
  `console.log("%c© ${Owner}. جميع الحقوق محفوظة — All rights reserved.\\n` +
  `يُمنع نسخ هذا الموقع أو كوده أو صوره أو إعادة استخدامها دون إذن خطي.\\n` +
  `Copying this site, its code or its images without written permission is prohibited.",` +
  `"color:#3544a2;font:500 13px system-ui,sans-serif");`;

const Options: Parameters<typeof JavaScriptObfuscator.obfuscate>[1] = {
  target: 'browser-no-eval',
  seed: 20260101, // the same source gives the same output, so cached file names stay truthful
  compact: true,
  identifierNamesGenerator: 'hexadecimal',
  renameGlobals: false,
  stringArray: true,
  stringArrayEncoding: ['base64'],
  stringArrayThreshold: 0.75,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  controlFlowFlattening: true,
  controlFlowFlatteningThreshold: 0.1,
  deadCodeInjection: false,
  selfDefending: false,
  debugProtection: false,
  disableConsoleOutput: false,
  transformObjectKeys: false,
  unicodeEscapeSequence: false,
  sourceMap: false,
};

// Rollup's own helpers (ids starting with \0) count as library code too.
const isVendor = (id: string) => id.includes('/node_modules/') || id.startsWith('\0');

const vendorChunk = (id: string): string | undefined => {
  if (id.startsWith('\0')) return id.includes('/node_modules/') ? vendorChunk(id.slice(1)) : 'vendor';
  const m = id.match(/\/node_modules\/((?:@[^/]+\/)?[^/]+)\//);
  if (!m) return undefined;
  return ['react', 'react-dom', 'scheduler'].includes(m[1]) ? 'vendor' : `lib-${m[1].replace(/[@/]/g, '')}`;
};

export function protect(): Plugin {
  return {
    name: 'medlink-protect',
    apply: 'build',
    enforce: 'post',
    config() {
      // Third-party libraries go to files of their own, one per package, which are left as is: only our code is
      // scrambled. A library the site loads only when needed (the QR reader, for one) keeps loading only then.
      return { build: { rollupOptions: { output: { manualChunks: vendorChunk } } } };
    },
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== 'chunk') continue;
        const own = Object.keys(file.modules).some(id => !isVendor(id));
        let code = file.code;
        if (own) {
          // The notice goes with each site's start file (src/main.tsx), which every page of the site loads.
          if (Object.keys(file.modules).some(id => id.endsWith('/src/main.tsx'))) code = ConsoleNotice + code;
          code = JavaScriptObfuscator.obfuscate(code, Options).getObfuscatedCode();
        }
        file.code = Banner + code;
      }
    },
  };
}
