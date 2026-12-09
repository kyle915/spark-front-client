export function prospectPinSvg(size = 24): string {
  const half = size / 2;
  const r = half - 2.5;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <circle cx="${half}" cy="${half}" r="${r}" fill="#ffffff" stroke="#6366f1" stroke-width="2.2" stroke-dasharray="3 2"/>
    <path d="M${half} ${half - 4.2}v8.4M${half - 4.2} ${half}h8.4" stroke="#4f46e5" stroke-width="2" stroke-linecap="round"/>
  </svg>`;
}
