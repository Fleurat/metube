// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
    rules: {
      // expo-video's VideoPlayer is a mutable native shared object by design
      // (`player.loop = true`, `player.currentTime = t`); the compiler-backed
      // immutability rule can't tell it apart from React state.
      'react-hooks/immutability': 'off',
    },
  },
]);
