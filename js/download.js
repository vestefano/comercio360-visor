// Button with the latest version of the drivers' app.

import { joinParts, prettyDate } from './format.js';

/** Fills the link with what driver-app/publish.sh left in app/. Without a published version it stays hidden. */
export async function setUpDownload(link, details) {
  try {
    const response = await fetch('app/version.json', { cache: 'no-cache' });
    if (!response.ok) return;
    const { versionCode, versionName, date, megabytes } = await response.json();
    // the version in the address avoids getting an old copy kept by the browser
    link.href = `app/Comercio360.apk?v=${versionCode}`;
    details.textContent = joinParts([`Versión ${versionName}`, prettyDate(date), `${megabytes} MB`, 'Android']);
    link.hidden = false;
  } catch {
    // the viewer works the same without the button
  }
}
