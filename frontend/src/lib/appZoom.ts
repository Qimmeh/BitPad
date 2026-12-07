/**
 * Electron's renderer starts from the app's 270% design scale. The web app uses
 * normal browser sizing; applying the Electron baseline there makes the whole
 * site overflow its viewport.
 */
export function getAppZoomMultiplier(): number {
  return typeof window !== 'undefined' && window.api?.setAppZoom ? 2.7 : 1;
}

export function getEffectiveAppZoomFactor(userZoom = 1): number {
  return getAppZoomMultiplier() * userZoom;
}
