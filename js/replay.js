// Replays the chosen trips along a timeline.

import { clock, dayOf, escapeHtml, prettyDate } from './format.js';
import { distance } from './geo.js';

const SPEEDS = [1, 2, 5, 10, 30, 60, 120, 300, 600];
const LONG_STOP = 2 * 60000; // long stops are cut to this
const ICONS = {
  play: 'M7 4v16l13-8z',
  pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
  stop: 'M6 6h12v12H6z',
};
const icon = (name) =>
  `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;

export class Replay {
  #ui;
  #onMove;
  #onPlay;
  #onStop;
  /** One entry per trip; times[i] is when its point i is reached, in milliseconds of the timeline. */
  #segments = [];
  #total = 0;
  #position = 0;
  #speed = 60;
  #playing = false;
  #lastFrame = 0;

  /** ui: elements of the player. onMove(position) runs whenever the vehicle moves. */
  constructor({ ui, onMove, onPlay, onStop }) {
    this.#ui = ui;
    this.#onMove = onMove;
    this.#onPlay = onPlay;
    this.#onStop = onStop;
    ui.stop.innerHTML = icon('stop');
    ui.play.addEventListener('click', () => this.toggle());
    ui.stop.addEventListener('click', () => {
      this.#position = 0;
      this.pause();
      this.#onStop();
    });
    ui.slower.addEventListener('click', () => this.#changeSpeed(-1));
    ui.faster.addEventListener('click', () => this.#changeSpeed(1));
    ui.timeline.addEventListener('input', () => this.#moveTo(Number(ui.timeline.value)));
    ui.shorten.addEventListener('change', () => this.#rebuild());
  }

  get available() {
    return !this.#ui.player.hidden;
  }

  /** Moment being replayed, or null when it has not started. */
  get current() {
    return this.#position > 0 || this.#playing ? this.#at(this.#position) : null;
  }

  /** Starts over with other trips. */
  load(trips) {
    this.#playing = false;
    this.#position = 0;
    this.#build(trips);
  }

  toggle() {
    if (this.#playing) {
      this.pause();
      return;
    }
    if (this.#position >= this.#total) this.#position = 0;
    this.#playing = true;
    this.#lastFrame = performance.now();
    this.#onPlay();
    this.#updateControls();
    requestAnimationFrame((now) => this.#step(now));
  }

  pause() {
    this.#playing = false;
    this.#updateControls();
  }

  #step(now) {
    if (!this.#playing) return;
    const elapsed = Math.min(1000, now - this.#lastFrame);
    this.#lastFrame = now;
    if (this.#position + elapsed * this.#speed >= this.#total) this.#playing = false;
    this.#moveTo(Math.min(this.#total, this.#position + elapsed * this.#speed));
    if (this.#playing) requestAnimationFrame((next) => this.#step(next));
  }

  #moveTo(position) {
    this.#position = position;
    this.#updateControls();
    const at = this.#at(position);
    if (at) this.#onMove(at);
  }

  #changeSpeed(steps) {
    const i = SPEEDS.indexOf(this.#speed) + steps;
    this.#speed = SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, i))];
    this.#updateControls();
  }

  /** Changes how long stops count without losing the moment being shown. */
  #rebuild() {
    const before = this.current;
    this.#build(this.#segments.map((segment) => segment.trip));
    this.#moveTo(before ? this.#positionOf(before.trip, before.time) : 0);
  }

  /** Continuous timeline: one trip after another. */
  #build(trips) {
    const shorten = this.#ui.shorten.checked;
    let total = 0;
    this.#segments = [];
    for (const trip of trips) {
      if (trip.points.length < 2) continue;
      const times = [total];
      for (let i = 1; i < trip.points.length; i++) {
        const [a, b] = [trip.points[i - 1], trip.points[i]];
        const elapsed = b[0] - a[0];
        const parked = distance(a[1], a[2], b[1], b[2]) < 300;
        total += shorten && parked ? Math.min(elapsed, LONG_STOP) : elapsed;
        times.push(total);
      }
      this.#segments.push({ trip, times });
    }
    this.#total = total;
    this.#ui.player.hidden = !total;
    this.#ui.timeline.max = total || 1;
    this.#drawMarks();
    this.#updateControls();
  }

  /** Place and real time at a position of the timeline. */
  #at(position) {
    const segment = this.#segments.find((s) => position <= s.times.at(-1)) ?? this.#segments.at(-1);
    if (!segment) return null;
    const { trip, times } = segment;
    let low = 0;
    let high = times.length - 1;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (times[middle] <= position) low = middle;
      else high = middle;
    }
    const span = times[high] - times[low] || 1;
    const f = Math.max(0, Math.min(1, (position - times[low]) / span));
    const mix = (a, b) => a + (b - a) * f;
    return {
      trip,
      index: low,
      x: mix(trip.line[low][0], trip.line[high][0]),
      y: mix(trip.line[low][1], trip.line[high][1]),
      time: mix(trip.points[low][0], trip.points[high][0]),
    };
  }

  /** Position on the timeline of a real moment. */
  #positionOf(trip, time) {
    const { times } = this.#segments.find((segment) => segment.trip === trip);
    const { points } = trip;
    const i = points.findIndex((point) => point[0] >= time);
    if (i < 0) return times.at(-1);
    if (i === 0) return times[0];
    const f = (time - points[i - 1][0]) / (points[i][0] - points[i - 1][0] || 1);
    return times[i - 1] + (times[i] - times[i - 1]) * f;
  }

  #drawMarks() {
    this.#ui.marks.innerHTML = this.#segments
      .flatMap(({ trip }) =>
        trip.stops.map((stop) => {
          const left = (this.#positionOf(trip, stop.time) / this.#total) * 100;
          const title = escapeHtml(`${clock(stop.time)} ${stop.title}`);
          return `<i class="ball ball--${stop.color}" title="${title}" style="left:${left}%"></i>`;
        }),
      )
      .join('');
  }

  #updateControls() {
    const ui = this.#ui;
    ui.play.innerHTML = icon(this.#playing ? 'pause' : 'play');
    ui.play.setAttribute('aria-label', this.#playing ? 'Pausar' : 'Reproducir');
    ui.speed.textContent = `${this.#speed}×`;
    ui.slower.disabled = this.#speed === SPEEDS[0];
    ui.faster.disabled = this.#speed === SPEEDS.at(-1);
    ui.timeline.value = this.#position;
    const at = this.#at(this.#position);
    ui.clock.textContent = at ? `${prettyDate(dayOf(at.time))} ${clock(at.time)}` : '';
  }
}
