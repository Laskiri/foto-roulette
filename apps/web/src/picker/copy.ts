/** Danish UI text of the photo picker. */
export const pickerCopy = {
  title: 'Vælg dine billeder',
  intro: (playSetSize: number, maxPick: number) =>
    `Vælg op til ${maxPick} billeder – vi trækker ${playSetSize} tilfældige, som du kan godkende eller afvise.`,
  privacy:
    '🔒 Billeder renses for GPS/EXIF på din telefon før upload og slettes automatisk efter spillet',
  pick: '📸 Vælg billeder fra kamerarulle',
  addMore: '+ Tilføj flere',
  redraw: (count: number) => `🎲 Bland udvalg (${count})`,
  vetoHint: 'Tryk ✕ for at afvise et billede',
  plant: '🌱 Plant et foto',
  planted: '🌱 Plantet',
  plantHint: 'Du kan plante ét billede. Tryk på “🌱 Plantet” for at fortryde.',
  plantPhoto: (position: number) => `Plant et foto: billede ${position}`,
  plantedPhoto: (position: number) => `Plantet: billede ${position}`,
  veto: (position: number) => `Afvis billede ${position}`,
  photo: (position: number) => `Billede ${position}`,
  pendingPhoto: (position: number) => `Billede ${position} klargøres`,
  progress: (completed: number, total: number) =>
    `Renser metadata og klargør ${completed} / ${total} billeder…`,
  count: (count: number) => `${count} ${count === 1 ? 'billede' : 'billeder'} valgt`,
  range: (min: number, recommended: number, max: number) =>
    `Mindst ${min} · anbefalet ${recommended} · højst ${max}`,
  tooFew: (missing: number) => `Der mangler ${missing} for at nå minimum`,
  overLimit: (ignored: number, maxPick: number) =>
    `${ignored} ${ignored === 1 ? 'fil blev' : 'filer blev'} ignoreret – du kan højst vælge ${maxPick} billeder`,
  duplicates: (count: number) =>
    `${count} ${count === 1 ? 'billede var' : 'billeder var'} allerede valgt`,
  shortfall: (missing: number) =>
    `For mange filer kunne ikke indlæses, så udvalget mangler ${missing} ${missing === 1 ? 'billede' : 'billeder'}. Bland udvalget eller tilføj flere for at prøve igen.`,
  exhausted: 'Der er ikke flere nye billeder at trække fra dit udvalg.',
  exhaustedAddMore: 'Tryk på “+ Tilføj flere” for at få nye.',
} as const;
