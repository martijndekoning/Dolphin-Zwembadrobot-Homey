'use strict';

/**
 * Error codes and clean mode names, in English and Dutch.
 * Error codes and instructions follow the Home Assistant integration
 * github.com/sh00t2kill/dolphin-robot (translations/en.json).
 */

const ERRORS = {
  0: ['OK', 'OK'],
  1: ['DC in voltage', 'Ingangsspanning (DC)'],
  2: ['Out of water', 'Niet in het water'],
  3: ['Impeller overload', 'Pomp overbelast'],
  4: ['Impeller 1 under load', 'Pomp 1 onderbelast'],
  5: ['Impeller overload', 'Pomp overbelast'],
  6: ['Impeller 2 under load', 'Pomp 2 onderbelast'],
  7: ['Drive overload', 'Aandrijving overbelast'],
  8: ['Drive 1 under load', 'Aandrijving 1 onderbelast'],
  9: ['Drive overload', 'Aandrijving overbelast'],
  10: ['Drive 2 under load', 'Aandrijving 2 onderbelast'],
  11: ['Wall/floor sensor', 'Wand-/vloersensor'],
  12: ['DC in voltage 23V', 'Ingangsspanning 23V'],
  13: ['Wall/floor sensor 2', 'Wand-/vloersensor 2'],
  14: ['Robot stuck', 'Robot zit vast'],
  15: ['Power supply overheat', 'Voeding oververhit'],
  16: ['Power supply overload', 'Voeding overbelast'],
  17: ['Impeller 1 driver failure', 'Storing aansturing pomp 1'],
  18: ['Impeller 2 driver failure', 'Storing aansturing pomp 2'],
  19: ['Drive 1 driver failure', 'Storing aansturing aandrijving 1'],
  20: ['Drive 2 driver failure', 'Storing aansturing aandrijving 2'],
  21: ['Servo overload', 'Servo overbelast'],
  22: ['Impeller 1 motor failure', 'Motorstoring pomp 1'],
  23: ['Impeller 2 motor failure', 'Motorstoring pomp 2'],
  24: ['Drive 1 motor failure', 'Motorstoring aandrijving 1'],
  25: ['Drive 2 motor failure', 'Motorstoring aandrijving 2'],
  255: ['OK', 'OK'],
};

const IMPELLER_STEPS = [
  [
    '1. Unplug the power supply.',
    '2. Clean the debris from the impeller opening.',
    '3. Dismantle the impeller compartment if the debris is inaccessible.',
    '4. Re-assemble the robot, plug in the power supply, and try to operate again.',
    '5. If the above does not help, contact your dealer.',
  ].join('\n'),
  [
    '1. Haal de stekker van de voeding eruit.',
    '2. Verwijder vuil uit de pompopening.',
    '3. Haal het pompcompartiment uit elkaar als je er niet bij kunt.',
    '4. Zet de robot weer in elkaar, steek de stekker erin en probeer opnieuw.',
    '5. Helpt dit niet, neem dan contact op met je dealer.',
  ].join('\n'),
];

const DRIVE_STEPS = [
  [
    '1. Unplug the power supply.',
    '2. Remove any object or blockage from the driving system.',
    '3. Plug in the power supply and try to operate again.',
    '4. If the above does not help, please contact your dealer.',
  ].join('\n'),
  [
    '1. Haal de stekker van de voeding eruit.',
    '2. Verwijder voorwerpen of blokkades uit de aandrijving (rupsen en wielen).',
    '3. Steek de stekker erin en probeer opnieuw.',
    '4. Helpt dit niet, neem dan contact op met je dealer.',
  ].join('\n'),
];

const INSTRUCTIONS = {
  3: IMPELLER_STEPS, 5: IMPELLER_STEPS, 7: DRIVE_STEPS, 9: DRIVE_STEPS,
};

const MODES = {
  all: ['Regular', 'Normaal'],
  short: ['Fast', 'Snel'],
  floor: ['Floor only', 'Alleen vloer'],
  water: ['Water line', 'Waterlijn'],
  ultra: ['Ultra clean', 'Ultra schoon'],
  stairs: ['Full coverage', 'Volledige dekking'],
  pickup: ['Pickup', 'Ophalen'],
  cove: ['Cove', 'Hoeken'],
  spot: ['Spot', 'Spot'],
  wall: ['Walls', 'Wanden'],
  tictac: ['Tic tac', 'Tic tac'],
  custom: ['Custom', 'Aangepast'],
};

const DAYS = {
  sunday: ['Sun', 'zo'],
  monday: ['Mon', 'ma'],
  tuesday: ['Tue', 'di'],
  wednesday: ['Wed', 'wo'],
  thursday: ['Thu', 'do'],
  friday: ['Fri', 'vr'],
  saturday: ['Sat', 'za'],
};

function idx(lang) {
  return lang === 'nl' ? 1 : 0;
}

function errorText(code, lang) {
  const entry = ERRORS[code];
  const unknown = lang === 'nl' ? `Onbekende fout ${code}` : `Unknown error ${code}`;
  return entry ? entry[idx(lang)] : unknown;
}

function errorInstructions(code, lang) {
  const entry = INSTRUCTIONS[code];
  if (entry) return entry[idx(lang)];
  return lang === 'nl'
    ? 'Kijk in de MyDolphin Plus-app of de handleiding voor deze foutcode.'
    : 'Check the MyDolphin Plus app or the manual for this error code.';
}

function modeName(mode, lang) {
  const entry = MODES[mode];
  return entry ? entry[idx(lang)] : mode;
}

function dayName(day, lang) {
  const entry = DAYS[day];
  return entry ? entry[idx(lang)] : day;
}

module.exports = {
  errorText, errorInstructions, modeName, dayName, MODES,
};
