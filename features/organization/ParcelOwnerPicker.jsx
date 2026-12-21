import React, { useState } from 'react';
import { label, normalize } from '../../domain.js';
import { ownerFields } from './page-model.mjs';
import { ownerForEdition } from '../../lib/owner-followup.mjs';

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
            {batch.map((p) => (
              <span key={p.cadastralId}>{p.cadastralId}</span>
            ))}
          </div>
        </>
      ) : (
        <h3>{parcel.cadastralId ? 'Parcelle ' + parcel.cadastralId : 'Parcelle dessinée'}</h3>
      )}
      {!parcel.id && <p>Le cadastre fournit les limites de la parcelle. Les contacts proviennent de votre association.</p>}
      <h3 className="parcel-section-title">Propriétaire / exploitant</h3>
      {parcel.id && (creating || selected !== parcel.ownerId) && (
        <p>Le changement de contact s’applique à toutes les éditions de l’association.</p>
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
