const fs = require('fs');
const path = require('path');

const appJsonPath = path.join(__dirname, '../app.json');
if (!fs.existsSync(appJsonPath)) {
  console.error('app.json not found!');
  process.exit(1);
}

const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));

if (!appJson.expo.android) {
  appJson.expo.android = {};
}

appJson.expo.android.targetSdkVersion = 36;
appJson.expo.android.blockedPermissions = appJson.expo.android.blockedPermissions || [];
if (!appJson.expo.android.blockedPermissions.includes('android.permission.INTERNET')) {
  appJson.expo.android.blockedPermissions.push('android.permission.INTERNET');
}

let buildPropsPlugin = appJson.expo.plugins.find(
  p => Array.isArray(p) && p[0] === 'expo-build-properties'
);

if (!buildPropsPlugin) {
  buildPropsPlugin = ['expo-build-properties', { android: {} }];
  appJson.expo.plugins.push(buildPropsPlugin);
}

if (!buildPropsPlugin[1].android) {
  buildPropsPlugin[1].android = {};
}
buildPropsPlugin[1].android.targetSdkVersion = 36;

fs.writeFileSync(appJsonPath, JSON.stringify(appJson, null, 2), 'utf8');
console.log('Successfully updated app.json with targetSdkVersion 36 and INTERNET blocking.');
