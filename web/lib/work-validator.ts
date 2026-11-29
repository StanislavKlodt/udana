// Netlify adds this suffix when compressing an HTTP response. Keep the original
// content hash for the next authenticated polling request.
export function workValidator(value: string) {
  return value.trim().replace(/^W\//,'').replace(/^"([a-f0-9]{64})-df"$/,'"$1"');
}
