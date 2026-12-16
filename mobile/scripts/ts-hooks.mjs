// Lets `node --test` load the app's TypeScript helpers: Node strips the types, this adds the ".ts" the
// app's imports leave out. Only for pure modules (no React Native imports).
import { registerHooks } from 'node:module';
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && !/\.[cm]?[jt]sx?$/.test(specifier)) {
      try { return next(specifier + '.ts', context); } catch { /* fall back to the plain specifier */ }
    }
    return next(specifier, context);
  },
});
