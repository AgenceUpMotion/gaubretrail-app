import React from 'react';
import { runnerProgressAt } from '../domain.js';

function contrastingTextColor(color) {
  const match = /^#([0-9a-f]{6})$/i.exec(color || '');
  if (!match) return '#fff';
  const rgb = [0, 2, 4].map((offset) => parseInt(match[1].slice(offset, offset + 2), 16) / 255);
  const linear = rgb.map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  const luminance = linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  return luminance > 0.179 ? '#171535' : '#fff';
}

export function liveRunnerPairAt(course, atMinutes) {
  const first = runnerProgressAt(course, atMinutes, 'firstDuration');
  const last = runnerProgressAt(course, atMinutes, 'lastDuration');
  return first && last && last.state === 'running' ? { first, last } : null;
}

function LiveBadge({ course, first, state }) {
  return (
    <>
      <span className="live-map-marker-symbol" aria-hidden="true">
        {first ? '1' : 'D'}
      </span>
      <span className="live-map-marker-copy">
        <strong className="live-map-marker-distance">
          {Number(course.distance).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km
        </strong>
        <span className="live-map-marker-detail">
          <strong>{course.name}</strong>
          <small>
            {first ? '1er' : 'Dernier'} · {state}
          </small>
        </span>
      </span>
    </>
  );
}

export function createLiveMarkerElement(course, kind, runner, views) {
  const element = document.createElement('div');
  element.className = `live-map-marker ${kind}`;
  element.setAttribute('role', 'button');
  element.setAttribute('tabindex', '0');
  element.setAttribute('aria-expanded', 'false');
  updateLiveMarkerElement(element, course, kind, runner, views);
  return element;
}

export function updateLiveMarkerElement(element, course, kind, runner, views) {
  const first = kind === 'first';
  element.style.setProperty('--live-course-color', course.color || '#333399');
  element.style.setProperty('--live-marker-text-color', contrastingTextColor(course.color || '#333399'));
  const state = runner.state === 'finished' ? 'arrivé' : `${Math.round(runner.progress * 100)} %`;
  views.render(element, <LiveBadge course={course} first={first} state={state} />);
  element.title = `${first ? 'Premier' : 'Dernier'} concurrent · ${course.name} · ${state}`;
  element.setAttribute('aria-label', element.title);
}

export function toggleLiveMarkerDetails(element, elements) {
  const expanded = element.getAttribute('aria-expanded') === 'true';
  for (const marker of elements) {
    marker.classList.remove('is-expanded');
    marker.setAttribute('aria-expanded', 'false');
  }
  if (!expanded) {
    element.classList.add('is-expanded');
    element.setAttribute('aria-expanded', 'true');
  }
}
