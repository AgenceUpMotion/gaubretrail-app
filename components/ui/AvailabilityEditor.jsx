import React from 'react';

export default function AvailabilityEditor({ value = [], onChange, date = '', disabled = false,
  description = 'Indiquez des horaires précis pour permettre l’affectation automatique. Sans créneau, l’équipe vous affectera manuellement.', compact = false }) {
  const update = (index, key, text) => onChange(value.map((slot, i) => i === index ? { ...slot, [key]: text } : slot));
  const add = () => onChange([...value, { date, start: '', end: '' }]);
  // Explicit overnight choice: no implicit date change when an end time is entered.
  const nextDay = day => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return '';
    const timestamp = Date.parse(day + 'T12:00:00Z');
    return Number.isFinite(timestamp) ? new Date(timestamp + 86400000).toISOString().slice(0,10) : '';
  };
  if (compact) return <fieldset className="availability-editor availability-compact" disabled={disabled}>
    <legend>Créneaux disponibles</legend>
    <p>{description}</p>
    {value.map((slot, index) => {
      const overnight = Object.hasOwn(slot, 'endDate');
      const needsEndDate = slot.start && slot.end && slot.end <= slot.start && !overnight;
      return <div className="availability-card" key={index}>
        <div className="availability-card-head"><strong>Créneau {index + 1}</strong>
          <button type="button" className="availability-remove" aria-label={`Supprimer le créneau ${index + 1}`} onClick={() => onChange(value.filter((_, i) => i !== index))}>Retirer</button>
        </div>
        <label className="join-field">Date<input type="date" required aria-label={`Date du créneau ${index + 1}`} value={slot.date} onChange={e => {
          const newDate=e.target.value;
          onChange(value.map((item,i)=>i===index?{...item,date:newDate,...(overnight?{endDate:nextDay(newDate)}:{})}:item));
        }}/></label>
        <div className="availability-times">
          <label className="join-field">Heure de début<input type="time" required aria-label={`Début du créneau ${index + 1}`} value={slot.start} onChange={e => update(index, 'start', e.target.value)}/></label>
          <label className="join-field">Heure de fin<input type="time" required aria-label={`Fin du créneau ${index + 1}`} value={slot.end} onChange={e => update(index, 'end', e.target.value)}/></label>
        </div>
        <label className="availability-night"><input type="checkbox" checked={overnight} disabled={!slot.date} onChange={e => {
          if(e.target.checked)update(index,'endDate',nextDay(slot.date));
          else onChange(value.map((item,i)=>{if(i!==index)return item;const {endDate,...rest}=item;return rest;}));
        }}/><span>Se termine un autre jour</span></label>
        {overnight && <label className="join-field">Date de fin<input type="date" required min={nextDay(slot.date)||undefined} aria-label={`Date de fin du créneau ${index + 1}`} value={slot.endDate} onChange={e => update(index, 'endDate', e.target.value)}/></label>}
        {needsEndDate && <p className="availability-hint">Si vous terminez après minuit, cochez « Se termine un autre jour ».</p>}
      </div>;
    })}
    <button type="button" className="availability-add" disabled={value.length >= 20} onClick={add}>+ Ajouter un créneau</button>
  </fieldset>;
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
