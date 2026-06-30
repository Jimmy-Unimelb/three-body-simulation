const DEFAULT_VOLUME = 0.32;
const MIN_VOLUME = 0;
const MAX_VOLUME = 1;
const TRACK_URL = '/assets/audio/starfire-scott-buckley.mp3';

function clampVolume(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return DEFAULT_VOLUME;
  }
  return Math.min(MAX_VOLUME, Math.max(MIN_VOLUME, numeric));
}

export function createSpaceAudio() {
  if (typeof window.Audio !== 'function') {
    return {
      start: async () => {},
      stop: () => {},
      setVolume: () => {},
      isSupported: false
    };
  }

  const track = new Audio(TRACK_URL);
  track.loop = true;
  track.preload = 'metadata';
  track.volume = DEFAULT_VOLUME;

  let currentVolume = DEFAULT_VOLUME;

  return {
    async start() {
      track.volume = currentVolume;
      await track.play();
    },
    stop() {
      track.pause();
    },
    setVolume(value) {
      currentVolume = clampVolume(value);
      track.volume = currentVolume;
    },
    isSupported: true
  };
}
