export function eventName(settings) {
  return settings?.eventName || settings?.association?.name || 'Gaubre’Trail';
}
