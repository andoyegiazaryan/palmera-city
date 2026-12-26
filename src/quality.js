// Chooses the quality level from measured frame times. Quality only goes down after the trial,
// so it never switches up and down again and again.
import { config } from './config.js';

const c = config.quality;

export function createQuality(setting) {
  const q = {
    setting,
    level: setting === 'high' ? 'high' : 'standard',
    pixelRatio: c.pixelRatio,
    trial: setting === 'auto',
    // Frames per second to aim for. The trial runs free, to see how much time is left over.
    get fps() { return q.trial ? 60 : c[q.level].fps; },
    // Called for every drawn picture while driving. Returns true when something changed.
    frame,
  };
  let time = 0;
  let frames = 0;
  let late = 0;

  const restart = () => { time = frames = late = 0; };

  function frame(seconds) {
    if (seconds > 0.25) return false;                  // the game was paused or the phone was busy
    time += seconds;
    frames++;
    if (seconds > 1 / 45) late++;
    if (q.trial) {
      if (time < c.trialTime) return false;
      const fast = frames / time > 56 && late / frames < 0.04;
      q.trial = false;
      restart();
      if (fast) q.level = 'high';
      return true;
    }
    if (time < c.slowTime) return false;
    const slow = frames / time < c[q.level].fps * 0.9;
    restart();
    if (!slow) return false;
    if (q.pixelRatio > c.lowestPixelRatio) {
      q.pixelRatio = Math.max(c.lowestPixelRatio, q.pixelRatio - c.pixelRatioStep);
      return true;
    }
    if (q.level === 'high') {
      q.level = 'standard';
      return true;
    }
    return false;
  }
  return q;
}
