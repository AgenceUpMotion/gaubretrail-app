import React, { useRef } from 'react';
import { label } from '../../domain.js';
import ActionIcon from '../../components/ui/ActionIcon';

export default function CadastreTools({
  owner,
  parcels,
  history,
  bulk,
  pending,
  message,
  onToggle,
  onDraw,
  onFinish,
  onConfirm,
  onLocate,
  onRemove,
}) {
  const panel = useRef(null);
  const count = parcels.length;
  const hint = pending
    ? pending > 1
      ? `${pending} recherches en cours…`
      : 'Recherche en cours…'
    : message ||
      (bulk ? 'Cliquez pour sélectionner ou retirer une parcelle.' : 'Cliquez sur une parcelle du cadastre.');
  return (
    <div className="parcel-tools">
      <div id="parcelHint" role="status">
        {owner && <strong>Contact · {label(owner)}</strong>}
        <span>{hint}</span>
      </div>
      {bulk && count > 0 && (
        <details className="parcel-review" ref={panel}>
          <summary>Vérifier la sélection ({count})</summary>
          <ul>
            {parcels.map((parcel) => {
              const id = parcel.cadastralId;
              const previous = history.get(id)?.[0];
              return (
                <li key={id}>
                  <button
                    type="button"
                    className="parcel-locate"
                    aria-label={'Localiser ' + id}
                    onClick={() => {
                      panel.current.open = false;
                      onLocate(parcel);
                    }}
                  >
                    <ActionIcon name="map" />
                    <span>
                      {id}
                      {previous && (
                        <small>
                          {previous.edition.name} · {label(previous.owner)}
                        </small>
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={'Retirer ' + id + ' de la sélection'}
                    title="Retirer de la sélection"
                    disabled={!!pending}
                    onClick={() => onRemove(parcel)}
                  >
                    <ActionIcon name="x" />
                  </button>
                </li>
              );
            })}
          </ul>
        </details>
      )}
      <div className="parcel-buttons">
        <button type="button" aria-pressed={bulk} disabled={!!pending} onClick={onToggle}>
          Sélection multiple
        </button>
        {bulk ? (
          <button type="button" className="parcel-confirm" disabled={!count || !!pending} onClick={onConfirm}>
            Associer ({count})
          </button>
        ) : (
          <button type="button" disabled={!!pending} onClick={onDraw}>
            Dessiner une parcelle
          </button>
        )}
        <button type="button" onClick={onFinish}>
          Terminer
        </button>
      </div>
    </div>
  );
}
