// Loaded by `npm test` (node --import). Next's bundler resolves `next/server`, but Node's ES module loader
// needs the file name (the package has no exports map), so the route and proxy tests map it here.
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier === 'next/server' ? 'next/server.js' : specifier, context);
  },
});
