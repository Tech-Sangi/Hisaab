// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'android/*', 'ios/*', '.expo/*'],
  },
  {
    rules: {
      // These React Compiler rules flag patterns this app uses on purpose and that are correct without the
      // compiler (which the app doesn't use): Animated.Value kept in useRef and read while rendering, and
      // resetting a form or sheet in an effect when it opens. Kept visible as warnings to tidy over time.
      'react-hooks/refs': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/purity': 'warn',
      'react-hooks/immutability': 'warn',
      // TypeScript already checks namespace members; this rule can't follow expo-notifications' `export *`.
      'import/namespace': 'off',
    },
  },
]);
