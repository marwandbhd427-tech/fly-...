import fs from 'node:fs';
import path from 'node:path';

const manifestPath = path.resolve('android/app/src/main/AndroidManifest.xml');
if (!fs.existsSync(manifestPath)) {
  throw new Error(`Android manifest not found: ${manifestPath}`);
}

let xml = fs.readFileSync(manifestPath, 'utf8');
const activityRegex = /<activity\b([^>]*\bandroid:name="[^"]*MainActivity"[^>]*)>/s;
const match = xml.match(activityRegex);
if (!match) {
  throw new Error('Could not find the MainActivity declaration in AndroidManifest.xml');
}
let attributes = match[1];
if (/\bandroid:screenOrientation="[^"]*"/.test(attributes)) {
  attributes = attributes.replace(/\bandroid:screenOrientation="[^"]*"/, 'android:screenOrientation="landscape"');
} else {
  attributes += '\n            android:screenOrientation="landscape"';
}
xml = xml.replace(activityRegex, `<activity${attributes}>`);
fs.writeFileSync(manifestPath, xml);
console.log('Configured MainActivity to force landscape orientation.');
