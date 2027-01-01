// Icons aus dem Sprite icons.svg (Phosphor Duotone, MIT, siehe LICENSES-ICONS.md). Reine Zierde: die Bedeutung steht immer auch als Text da.
export const icon = (name, cls = '') => `<svg class="pi${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="icons.svg#${name}"/></svg>`;

export const MODE_ICON = { morgen: 'sun-horizon', ruhe: 'couch', aktivitaet: 'sneaker-move', atemuebung: 'wind', ekg: 'pulse', tag: 'notebook' };
/** Icon einer Verlaufszeile: Messmodus, bei Aktivitäten die Art */
const KIND_ICON = { arztbesuch: 'stethoscope', haushalt: 'broom', sonstiges: 'sparkle' };
export const rowIcon = (mode, activity) => (mode === 'aktivitaet' && KIND_ICON[activity]) || MODE_ICON[mode] || 'heartbeat';

const ACT_ICON = {
  Spaziergang: 'person-simple-walk', Haushalt: 'broom', Einkaufen: 'basket', Arbeit: 'briefcase', Arzttermin: 'stethoscope',
  'Besuch/Treffen': 'users-three', Bildschirm: 'laptop', Autofahren: 'car', Sport: 'barbell', 'Hinlegen/Pause': 'bed', Telefonat: 'phone', 'Offene Messung': 'sneaker-move', 'Aktivität laut Uhr': 'sneaker-move', Aufregung: 'lightning', 'Lärm und Reize': 'speaker-high',
};
/** Icon einer Tagebuch-Aktivität; eigene Einträge bekommen ein neutrales */
export const actIcon = (name) => ACT_ICON[name] || 'sparkle';

export const Q_ICON = {
  q_fatigue: 'battery-low', q_cognition: 'brain', q_dizziness: 'spiral', q_headache: 'head-circuit', q_muscle_pain: 'lightning',
  q_muscle_weakness: 'barbell', q_crash: 'trend-down', q_infection: 'thermometer', q_load: 'sneaker-move',
};
