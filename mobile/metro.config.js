const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
// The existing pure TypeScript modules are canonical until extraction to packages/.
config.watchFolders = [...new Set([...(config.watchFolders || []), path.resolve(__dirname, '../frontend/src/domain')])];
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];
module.exports = config;
