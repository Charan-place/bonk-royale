// Anonymous usage counts (which games are played, on which kind of device). No ids, no cookies, and
// nothing is sent when the browser asks sites not to track.
export const device = () => (window.matchMedia('(pointer: coarse)').matches ? 'mobile' : 'desktop');

const optedOut = () => navigator.globalPrivacyControl === true || navigator.doNotTrack === '1';

export function track(name, game = '', ms = 0) {
  if (optedOut()) return;
  fetch('/api/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, game, device: device(), ms: Math.round(ms) }),
    keepalive: true,
  }).catch(() => {});
}
