const fs = require('fs');
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

// Load shared codebase/.env into process.env for EXPO_PUBLIC_* variables
const sharedEnvPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(sharedEnvPath)) {
  for (const line of fs.readFileSync(sharedEnvPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx > 0) {
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

const config = getDefaultConfig(__dirname);

module.exports = config;
