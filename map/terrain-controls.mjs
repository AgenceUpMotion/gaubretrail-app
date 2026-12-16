import { terrainOptions } from '../lib/terrain-options.mjs';

export function applyTerrainOptions(options = {}, localVenue = true) {
  const panel = document.getElementById('terrainOptions');
  if (!panel) return;
  const allowed = option => options.enabled !== false && options[option.key] !== false
    && (!option.local || localVenue) && (!option.needsRelief || options.relief !== false);
  panel.hidden = !terrainOptions.some(allowed);
  for (const option of terrainOptions) {
    const disabled = !allowed(option);
    for (const id of option.controls) {
      const control = document.getElementById(id);
      const changed = control.disabled !== disabled;
      control.disabled = disabled;
      // These two buttons also depend on the traces available in the active edition.
      if (id === 'courseBoard' || id === 'flyOpen') {
        if (disabled) control.hidden = true;
        continue;
      }
      (control.closest('label') || control).hidden = disabled;
      if (!changed) continue;
      if (control.type === 'checkbox') {
        control.checked = !disabled && control.defaultChecked;
        control.dispatchEvent(new Event('change'));
      } else if (disabled && id === 'reliefScale') {
        control.value = control.defaultValue;
        document.getElementById('reliefValue').textContent = '×' + control.value;
        if (document.getElementById('terrainToggle').checked) control.dispatchEvent(new Event('input'));
      } else if (disabled && id === 'reliefQuality' && control.dataset.initialQuality) {
        control.value = control.dataset.initialQuality;
        control.dispatchEvent(new Event('change'));
      }
    }
  }
  panel.querySelector('.terrain-buttons').hidden = !panel.querySelector('.terrain-buttons button:not(:disabled)');
  const flat = document.getElementById('terrainToggle').disabled;
  document.querySelector('.view-badge').innerHTML = flat ? 'Carte 2D' : '<span>⛰</span> Carte 3D';
  document.querySelector('.panel-intro').textContent = flat
    ? 'Choisissez une distance puis explorez le tracé sur la carte.'
    : 'Choisissez une distance puis explorez le tracé en relief.';
  const heading = document.getElementById('mapHeading');
  if (!document.body.classList.contains('edition-winter')) heading.textContent = flat ? 'Les parcours' : 'Les parcours en relief';
  document.getElementById('landscapeStatus').hidden = options.relief === false || options.quality === false;
}
