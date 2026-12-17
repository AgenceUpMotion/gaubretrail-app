import React from 'react';
export default function FlightPlayer({
  courses,
  selected,
  choose,
  dismiss,
  progress,
  caption,
  line,
  km,
  distance,
  seek,
  playing,
  play,
  reset,
  speed,
}) {
  return (
    <>
      {' '}
      <div className="flight-head">
        <strong>Survol</strong>
        <select
          aria-label="Parcours à survoler"
          id="flyCourse"
          value={selected}
          onChange={(event) => choose(event.target.value)}
        >
          {courses.map((course) => (
            <option key={course.id} value={course.id}>
              {course.name}
            </option>
          ))}
        </select>
        <button type="button" aria-label="Fermer le survol" id="flyClose" onClick={dismiss}>
          ×
        </button>
      </div>
      <output id="flightProgress" aria-live="off">
        {progress}
      </output>
      <div id="flightDetails">{caption}</div>
      <div className="flight-scrub">
        <svg viewBox="0 0 600 36" preserveAspectRatio="none" aria-hidden="true">
          <path id="flyGraph" d={line} fill="none" stroke="currentColor" strokeWidth="2"></path>
        </svg>
        <input
          id="flySlider"
          aria-label="Distance parcourue en kilomètres"
          type="range"
          min="0"
          step="0.001"
          value={km}
          disabled={!distance}
          max={distance || 1}
          onInput={(event) => seek(Number(event.target.value))}
        />
      </div>
      <div className="flight-actions">
        <button id="flyPlay" aria-pressed={playing} disabled={!distance} onClick={play}>
          {playing ? 'Ⅱ Pause' : '▶ Lecture'}
        </button>
        <select
          id="flySpeed"
          onChange={(event) => speed(Number(event.target.value))}
          aria-label="Vitesse de survol"
          defaultValue="1"
        >
          <option value="0.5">×0,5</option>
          <option value="1">×1</option>
          <option value="2">×2</option>
          <option value="4">×4</option>
        </select>
        <button id="flyReset" onClick={reset}>
          Vue d’ensemble
        </button>
      </div>
    </>
  );
}
