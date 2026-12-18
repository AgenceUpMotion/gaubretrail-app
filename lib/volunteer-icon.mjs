// Change the version with the artwork so installed apps can refresh cached PNGs.
export function volunteerIcon(size, purpose = 'any') {
  return `/benevole-icon/${size}?v=kelpost${purpose === 'maskable' ? '&maskable=1' : ''}`;
}
