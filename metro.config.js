const { getDefaultConfig } = require('expo/metro-config');
const jsoMetroPlugin = require('obfuscator-io-metro-plugin')(
  {
    compact: true,
    controlFlowFlattening: false,
    deadCodeInjection: false,
    debugProtection: false,
    identifierNamesGenerator: 'hexadecimal',
    renameGlobals: false,
    selfDefending: false,
    stringArray: true,
    stringArrayEncoding: ['base64'],
    stringArrayThreshold: 0.75,
    unicodeEscapeSequence: false,
  },
  {
    runInDev: false,
    logObfuscatedFiles: true,
  }
);

const config = getDefaultConfig(__dirname);

module.exports = {
  ...config,
  ...jsoMetroPlugin,
};
