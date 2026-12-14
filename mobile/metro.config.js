// The app shares the VAT maths (web/vat.ts) and the generated API types (web/generated/api.ts)
// with the website, so the bill a phone shows is worked out exactly as the server posts it.
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);
config.watchFolders = [path.resolve(__dirname, '../web')];
module.exports = config;
