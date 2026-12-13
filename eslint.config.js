// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'functions/*'],
  },
  {
    rules: {
      // HTML-only concern: React Native <Text> renders ' and " literally.
      'react/no-unescaped-entities': 'off',
    },
  },
]);
