export const TIME_SLOTS: { value: string; label: string }[] = (() => {
  const out: { value: string; label: string }[] = [];
  for (let m = 0; m <= 23 * 60 + 30; m += 30) {
    const h24 = Math.floor(m / 60);
    const min = m % 60;
    const h12 = ((h24 + 11) % 12) + 1;
    const ampm = h24 < 12 ? "AM" : "PM";
    const value = `${String(h24).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
    const label = `${h12}:${String(min).padStart(2, "0")} ${ampm}`;
    out.push({ value, label });
  }
  return out;
})();
