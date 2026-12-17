import React, { useMemo, useState } from 'react';
import { label, normalize } from '../../domain.js';
import { ownerFields } from './page-model.mjs';
import { ownerForEdition, parcelContactHistory } from '../../lib/owner-followup.mjs';

function AgreementField({ status = 'to_contact' }) {
  const [value, setValue] = useState(status);
  return (
    <div className="parcel-agreement">
      <label>
        Accord de passage
        <select
          name="parcelAgreementStatus"
          data-owner-field="agreementStatus"
          data-tone={value}
          value={value}
          onChange={(event) => setValue(event.target.value)}
        >
          {Object.entries(ownerFields.agreementStatus[1]).map(([id, title]) => (
            <option key={id} value={id}>{title}</option>
          ))}
        </select>
      </label>
      <small>Commun à toutes les parcelles de ce contact pour cette édition. Vérifiez qu’il couvre ce passage.</small>
    </div>
  );
}

export default function ParcelOwnerPicker({ state, editionId, parcel, batch }) {
  const [selected, setSelected] = useState(parcel.ownerId || '');
  const [creating, setCreating] = useState(!state.owners.length);
  const [query, setQuery] = useState('');
  const history = useMemo(() => parcelContactHistory(state, editionId), [state, editionId]);
  const suggestions = useMemo(() => {
    if (!batch) return history.get(parcel.cadastralId) || [];
    const contacts = new Map();
    for (const { cadastralId } of batch) {
      const previous = history.get(cadastralId)?.[0];
      if (!previous) continue;
      const { owner } = previous;
      const entry = contacts.get(owner.id) || { owner, count: 0 };
      entry.count++;
      contacts.set(owner.id, entry);
    }
    return [...contacts.values()].sort((a, b) => b.count - a.count);
  }, [history, parcel.cadastralId, batch]);
  const different = (batch || [parcel]).filter((p) => {
    const previous = history.get(p.cadastralId)?.[0];
    return previous && previous.owner.id !== selected;
  });
  const terms = normalize(query).trim().split(/\s+/);
  const matches = state.owners
    .filter((o) => {
      const text = normalize([label(o), o.email, o.phone].join(' '));
      return terms.every((t) => text.includes(t));
    })
    .sort((a, b) => label(a).localeCompare(label(b), 'fr'));
  const owner = state.owners.find((o) => o.id === selected);
  const description = (o) => [label(o), o.phone || o.email].filter(Boolean).join(' · ');
  return (
    <section className="parcel-picker" aria-label="Association au propriétaire">
      {batch ? (
        <>
          <h3>Un même contact pour toutes les parcelles</h3>
          <div className="parcel-references">
            {batch.map(({ cadastralId }) => {
              const previous = history.get(cadastralId)?.[0];
              return (
                <span key={cadastralId}>
                  <strong>{cadastralId}</strong>
                  {previous && (
                    <small>
                      {previous.edition.name} · {label(previous.owner)}
                    </small>
                  )}
                </span>
              );
            })}
          </div>
        </>
      ) : (
        <h3>{parcel.cadastralId ? 'Parcelle ' + parcel.cadastralId : 'Parcelle dessinée'}</h3>
      )}
      {!parcel.id && <p>Le cadastre fournit les limites de la parcelle. Les contacts proviennent de votre association.</p>}
      <h3 className="parcel-section-title">Propriétaire / exploitant</h3>
      {(owner || creating) && different.length > 0 && (
        <p className="parcel-warning" role="status">
          {different.length === 1
            ? `${different[0].cadastralId} était associée à ${label(history.get(different[0].cadastralId)[0].owner)} lors d’une autre édition.`
            : `${different.length} parcelles étaient associées à d’autres contacts lors d’éditions précédentes.`}{' '}
          Vérifiez le contact avant de valider.
        </p>
      )}
      {creating ? (
        <>
          <input type="hidden" name="newOwner" value="yes" />
          <div className="org-form-grid">
            <label>
              Nom ou raison sociale
              <input name="ownerLastName" required pattern=".*\S.*" />
            </label>
            <label>
              Prénom
              <input name="ownerFirstName" />
            </label>
            <label>
              Téléphone
              <input type="tel" name="ownerPhone" />
            </label>
            <label>
              Adresse e-mail
              <input type="email" name="ownerEmail" />
            </label>
            <label>
              Statut
              <select name="ownerRole">
                <option value="owner">Propriétaire</option>
                <option value="operator">Exploitant</option>
              </select>
            </label>
          </div>
          <AgreementField key="new-owner" />
          {state.owners.length > 0 && (
            <button type="button" onClick={() => setCreating(false)}>
              Retour à l’annuaire
            </button>
          )}
        </>
      ) : owner ? (
        <>
          <input type="hidden" name="ownerId" value={owner.id} />
          <div className="parcel-contact">
            <div>
              <strong>{label(owner)}</strong>
              {[owner.phone, owner.email].filter(Boolean).map((value, index) => (
                <small key={index}>{value}</small>
              ))}
            </div>
            <button type="button" onClick={() => setSelected('')}>
              Changer de contact
            </button>
          </div>
          <AgreementField key={owner.id} status={ownerForEdition(owner, editionId).agreementStatus} />
        </>
      ) : (
        <>
          {suggestions.length > 0 && (
            <div className="work-tools">
              <strong>Déjà associé lors d’une autre édition</strong>
              {suggestions.map(({ owner: o, edition, count }) => (
                <button type="button" key={o.id} onClick={() => setSelected(o.id)}>
                  Choisir {description(o)} ·{' '}
                  {batch ? `${count} sur ${batch.length} parcelles` : edition?.name}
                </button>
              ))}
            </div>
          )}
          <label>
            Rechercher un propriétaire ou un exploitant
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Nom, téléphone, e-mail…"
            />
          </label>
          <div className="parcel-results">
            {matches.slice(0, 8).map((o) => (
              <button type="button" key={o.id} onClick={() => setSelected(o.id)}>
                {description(o)}
              </button>
            ))}
            {!matches.length && <p>Aucun contact trouvé.</p>}
            {matches.length > 8 && <small>Précisez la recherche pour retrouver les autres contacts.</small>}
          </div>
          <button type="button" onClick={() => setCreating(true)}>
            + Créer un contact
          </button>
        </>
      )}
    </section>
  );
}
