const fs = require('fs');

const gpPath = 'android/gradle.properties';
if (fs.existsSync(gpPath)) {
  let gp = fs.readFileSync(gpPath, 'utf8');
  gp = gp.replace(/^(android\.)?kotlinVersion=.*$/gm, '').trim();
  gp += '\nkotlinVersion=1.9.25\nandroid.kotlinVersion=1.9.25\n';
  fs.writeFileSync(gpPath, gp, 'utf8');
}

const bgPath = 'android/build.gradle';
if (fs.existsSync(bgPath)) {
  let bg = fs.readFileSync(bgPath, 'utf8');
  if (/kotlinVersion\s*=/.test(bg)) {
    bg = bg.replace(/kotlinVersion\s*=\s*[^\n]+/, "kotlinVersion = '1.9.25'");
  } else {
    bg = bg.replace(/buildscript\s*\{/, "buildscript {\n    ext.kotlinVersion = '1.9.25'");
  }
  bg = bg.replace(
    /classpath\s*\(\s*['"]org\.jetbrains\.kotlin:kotlin-gradle-plugin(?::[^'"]+)?['"]\s*\)/,
    "classpath('org.jetbrains.kotlin:kotlin-gradle-plugin:1.9.25')"
  );
  bg = bg.replace(
    /buildscript\s*\{/,
    "buildscript {\n    configurations.all {\n        resolutionStrategy {\n            force 'org.jetbrains.kotlin:kotlin-gradle-plugin:1.9.25'\n        }\n    }"
  );
  fs.writeFileSync(bgPath, bg, 'utf8');
}

console.log('Kotlin 1.9.25 aplicado em gradle.properties e build.gradle.');
