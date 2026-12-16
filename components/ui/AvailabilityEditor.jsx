import React from 'react';

export default function AvailabilityEditor({ value = [], onChange, date = '', disabled = false,
  description = 'Indiquez des horaires précis pour permettre l’affectation automatique. Sans créneau, l’équipe vous affectera manuellement.' }) {
  const update = (index, key, text) => onChange(value.map((slot, i) => i === index ? { ...slot, [key]: text } : slot));
  return <fieldset className="availability-editor" disabled={disabled}><legend>Créneaux disponibles</legend>
    <p>{description}</p>
    {value.map((slot, index) => <div className="availability-slot" key={index}>
      <label>Date<input type="date" required aria-label={`Date du créneau ${index + 1}`} value={slot.date} onChange={e => update(index, 'date', e.target.value)}/></label>
      <label>De<input type="time" required aria-label={`Début du créneau ${index + 1}`} value={slot.start} onChange={e => update(index, 'start', e.target.value)}/></label>
      <label>À<input type="time" required aria-label={`Fin du créneau ${index + 1}`} value={slot.end} onChange={e => update(index, 'end', e.target.value)}/></label>
      <label>Date de fin si nuit<input type="date" aria-label={`Date de fin du créneau ${index + 1}`} value={slot.endDate || ''} onChange={e => update(index, 'endDate', e.target.value)}/></label>
      <button type="button" aria-label={`Supprimer le créneau ${index + 1}`} onClick={() => onChange(value.filter((_, i) => i !== index))}>Retirer</button>
    </div>)}
    <button type="button" disabled={value.length >= 20} onClick={() => onChange([...value, { date, start: '', end: '' }])}>+ Ajouter un créneau</button>
  </fieldset>;
}
