// Learn more: https://docs.expo.dev/guides/customizing-metro/
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

// youtubei.js's per-file ESM build has circular imports that Metro's CommonJS
// interop evaluates in the wrong order ("Cannot access 'Platform' before
// initialization"), so use the library's single-file React Native bundle instead.
const youtubeiBundle = path.resolve(__dirname, 'node_modules/youtubei.js/bundle/react-native.js');

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'youtubei.js/react-native') {
    return { type: 'sourceFile', filePath: youtubeiBundle };
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
