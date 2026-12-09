/* EDIT THIS FILE AFTER DEPLOYING THE CLOUDFLARE WORKER.
   Example: window.EVENT_CONFIG = { apiBaseUrl: 'https://your-worker.your-subdomain.workers.dev' };
   Keep the deployed Worker URL here. The form will not pretend to submit when no API is configured. */
window.EVENT_CONFIG = {
  apiBaseUrl: 'https://operation-doomsday-registration.indlasainikethreddy08.workers.dev',
  eventName: 'OPERATION DOOMSDAY — THE MULTIVERSE SHOWDOWN'
};

/* EDITABLE CINEMATIC INTRO + CHARACTER MOTION SETTINGS */
window.DOOMSDAY_INTRO = {
  enabled: true,
  title: 'OPERATION DOOMSDAY',
  subtitle: 'THE MULTIVERSE SHOWDOWN',
  statusText: 'REALITY BREACH DETECTED',
  durationMs: 5200,
  glitchIntensity: 1, // 0 = off, 1 = strong, 2 = extreme
  background: '#030504',
  accent: '#b7ff68',
  skipLabel: 'SKIP INTRO  ↗'
};
window.DOOMSDAY_MOTION = {
  enabled: true,
  revealDistance: 54,
  characterFloatSeconds: 5.5,
  staggerMs: 130,
  guestFloatSeconds: 6.5,
  characters: {
    wanda: { right: '2%', bottom: '5%', width: 'clamp(120px,19vw,270px)', height: 'clamp(180px,27vw,350px)' },
    spider: { right: '1%', top: '20%', width: 'clamp(100px,16vw,210px)', height: 'clamp(190px,30vw,390px)' },
    deadpool: { right: '2%', top: '8%', width: 'clamp(145px,24vw,320px)', height: 'clamp(110px,18vw,220px)' },
    deadpoolFaq: { right: '2%', bottom: '2%', width: 'clamp(130px,20vw,250px)', height: 'clamp(90px,14vw,160px)' }
  }
};
