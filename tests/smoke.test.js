const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const required = [
  'package.json',
  'capacitor.config.json',
  'www/index.html',
  'www/styles.css',
  'www/app.js',
  'android/gradlew',
  'android/app/build.gradle',
  '.github/workflows/build-android-apk.yml',
];

for (const rel of required) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) {
    throw new Error(`Missing required file: ${rel}`);
  }
}

execFileSync(process.execPath, ['--check', path.join(root, 'www/app.js')], { stdio: 'inherit' });
console.log(`AIHUB Mobile Smoke Test: ${required.length + 1} passed, 0 failed`);
