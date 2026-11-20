const beijingOffsetMs = 8 * 60 * 60 * 1000;

export function playerTimestamp(utcTimestamp: string) {
  const dateTime = `${utcTimestamp.replace(' ', 'T')}Z`;
  const utcTime = Date.parse(dateTime);
  const label = Number.isFinite(utcTime)
    ? new Date(utcTime + beijingOffsetMs).toISOString().slice(0, 19).replace('T', ' ')
    : utcTimestamp;
  return { dateTime, label };
}
