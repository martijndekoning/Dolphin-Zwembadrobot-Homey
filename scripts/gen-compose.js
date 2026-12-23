'use strict';

// Generates the driver's capabilities list, settings and Flow cards.
// Run from the app folder: node scripts/gen-compose.js

const fs = require('fs');

const t = (en, nl) => ({ en, nl });
const write = (file, data) => fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);

const driverFile = 'drivers/dolphin/driver.compose.json';
const driver = JSON.parse(fs.readFileSync(driverFile, 'utf8'));
driver.capabilities = [
  'onoff', 'dolphin_status', 'dolphin_clean_mode', 'dolphin_time_left', 'dolphin_next_cycle',
  'dolphin_filter', 'alarm_generic', 'dolphin_error', 'dolphin_offline', 'dolphin_rssi',
  'dolphin_cycle_count',
];
write(driverFile, driver);

const MODES = [
  ['all', 'Regular', 'Normaal'],
  ['short', 'Fast', 'Snel'],
  ['floor', 'Floor only', 'Alleen vloer'],
  ['water', 'Water line', 'Waterlijn'],
  ['ultra', 'Ultra clean', 'Ultra schoon'],
  ['stairs', 'Full coverage', 'Volledige dekking'],
];

const SCHEDULE_DAYS = [
  ['monday', 'Monday', 'maandag'],
  ['tuesday', 'Tuesday', 'dinsdag'],
  ['wednesday', 'Wednesday', 'woensdag'],
  ['thursday', 'Thursday', 'donderdag'],
  ['friday', 'Friday', 'vrijdag'],
  ['saturday', 'Saturday', 'zaterdag'],
  ['sunday', 'Sunday', 'zondag'],
];

const label = (id, en, nl) => ({ id, type: 'label', label: t(en, nl), value: '' });

write('drivers/dolphin/driver.settings.compose.json', [
  {
    type: 'group',
    label: t('Cleaning', 'Schoonmaken'),
    children: [
      {
        id: 'default_mode',
        type: 'dropdown',
        label: t('Mode when turned on', 'Modus bij aanzetten'),
        hint: t('Clean mode used when you turn the robot on from the device tile.', 'Schoonmaakmodus als je de robot aanzet vanaf de tegel.'),
        value: 'all',
        values: MODES.map(([id, en, nl]) => ({ id, label: t(en, nl) })),
      },
      ...MODES.map(([id, en, nl]) => ({
        id: `duration_${id}`,
        type: 'number',
        label: t(`Duration ${en} (min)`, `Duur ${nl} (min)`),
        hint: t('0 = the robot keeps its own cycle time for this mode.', '0 = de robot houdt zijn eigen cyclustijd voor deze modus.'),
        value: 0,
        min: 0,
        max: 600,
        step: 5,
      })),
    ],
  },
  {
    type: 'group',
    label: t('Homey schedule', 'Homey-schema'),
    children: [
      {
        id: 'hs_pattern',
        type: 'dropdown',
        label: t('Clean on', 'Schoonmaken op'),
        hint: t('Homey starts the robot on these days, separate from the robot\'s own schedule. "Per day" is set in the week overview: Apps → Dolphin Pool Robot → Configure app.', 'Homey start de robot op deze dagen, los van het eigen schema van de robot. "Per dag" stel je in via het weekoverzicht: Apps → Dolphin Zwembadrobot → App configureren.'),
        value: 'off',
        values: [
          { id: 'off', label: t('Off', 'Uit') },
          { id: 'daily', label: t('Every day', 'Elke dag') },
          { id: 'mon_sat', label: t('Monday – Saturday', 'Maandag – zaterdag') },
          { id: 'mon_fri', label: t('Monday – Friday', 'Maandag – vrijdag') },
          { id: 'weekend', label: t('Weekend', 'Weekend') },
          { id: 'custom', label: t('Per day (week overview)', 'Per dag (weekoverzicht)') },
        ],
      },
      {
        id: 'hs_time',
        type: 'text',
        label: t('Time (HH:mm)', 'Tijd (UU:mm)'),
        value: '00:01',
        pattern: '^([01]?\\d|2[0-3])[:.][0-5]\\d$',
        hint: t('In Homey\'s time zone.', 'In de tijdzone van je Homey.'),
      },
      { id: 'hs_mode', type: 'dropdown', label: t('Mode', 'Modus'), value: 'all', values: MODES.map(([id, en, nl]) => ({ id, label: t(en, nl) })) },
      {
        id: 'hs_duration',
        type: 'number',
        label: t('Duration (min)', 'Duur (min)'),
        hint: t('0 = the duration of the mode under Cleaning.', '0 = de duur van de modus bij Schoonmaken.'),
        value: 0,
        min: 0,
        max: 600,
        step: 5,
      },
      ...[1, 2].flatMap((n) => [
        {
          id: `hs_ex${n}_day`,
          type: 'dropdown',
          label: t(`Exception ${n}: day`, `Uitzondering ${n}: dag`),
          hint: n === 1 ? t('A day with another mode or duration, or no cleaning. A day outside the days above is added.', 'Een dag met een andere modus of duur, of zonder schoonmaken. Een dag buiten de dagen hierboven wordt toegevoegd.') : undefined,
          value: 'none',
          values: [{ id: 'none', label: t('None', 'Geen') }, ...SCHEDULE_DAYS.map(([id, en, nl]) => ({ id, label: t(en, nl) }))],
        },
        {
          id: `hs_ex${n}_mode`,
          type: 'dropdown',
          label: t(`Exception ${n}: mode`, `Uitzondering ${n}: modus`),
          value: 'off',
          values: [{ id: 'off', label: t('Do not clean', 'Niet schoonmaken') }, ...MODES.map(([id, en, nl]) => ({ id, label: t(en, nl) }))],
        },
        {
          id: `hs_ex${n}_duration`,
          type: 'number',
          label: t(`Exception ${n}: duration (min)`, `Uitzondering ${n}: duur (min)`),
          value: 0,
          min: 0,
          max: 600,
          step: 5,
        },
      ]).map((x) => { if (x.hint === undefined) delete x.hint; return x; }),
      {
        id: 'hs_paused',
        type: 'checkbox',
        label: t('Paused', 'Gepauzeerd'),
        hint: t('For example during holidays or in winter. Also possible from a Flow.', 'Bijvoorbeeld tijdens vakantie of in de winter. Kan ook vanuit een Flow.'),
        value: false,
      },
      {
        id: 'hs_alert_minutes',
        type: 'number',
        label: t('Not started alert after (min)', 'Melding niet gestart na (min)'),
        hint: t('The Flow trigger "Scheduled cycle did not start" fires when the robot is not cleaning this many minutes after a planned start. 0 = off.', 'De trigger "Geplande ronde is niet gestart" gaat af als de robot zoveel minuten na een geplande start niet schoonmaakt. 0 = uit.'),
        value: 10,
        min: 0,
        max: 120,
        step: 5,
      },
      label('hs_summary', 'Planned', 'Gepland'),
    ],
  },
  {
    type: 'group',
    label: t('Robot', 'Robot'),
    children: [
      label('product', 'Model', 'Model'),
      label('robot_type', 'Robot type', 'Robottype'),
      label('fw_robot', 'Robot firmware', 'Firmware robot'),
      label('fw_pws', 'Power supply firmware', 'Firmware voeding'),
      label('wifi_name', 'WiFi network', 'Wifinetwerk'),
      label('modes_supported', 'Supported modes', 'Ondersteunde modi'),
      label('schedule_summary', 'Weekly schedule', 'Weekschema'),
      label('email', 'Account', 'Account'),
    ],
  },
  {
    type: 'group',
    label: t('Notifications', 'Meldingen'),
    children: [
      {
        id: 'timeline',
        type: 'dropdown',
        label: t('Timeline notifications', 'Meldingen op de tijdlijn'),
        hint: t('A notification on the Homey timeline per cleaning cycle, with start and end time, duration, mode and any errors.', 'Een melding op de Homey-tijdlijn per schoonmaakronde, met begin- en eindtijd, duur, modus en eventuele fouten.'),
        value: 'end',
        values: [
          { id: 'off', label: t('Off', 'Uit') },
          { id: 'end', label: t('When a cycle ends', 'Als een ronde klaar is') },
          { id: 'both', label: t('When a cycle starts and ends', 'Bij start en einde van een ronde') },
        ],
      },
      {
        id: 'timeline_errors',
        type: 'checkbox',
        label: t('Notify errors right away', 'Fouten direct melden'),
        hint: t('Also put each error on the timeline the moment it occurs.', 'Zet elke fout ook meteen op de tijdlijn zodra hij optreedt.'),
        value: true,
      },
    ],
  },
  {
    type: 'group',
    label: t('Advanced', 'Geavanceerd'),
    children: [
      {
        id: 'debug_logging',
        type: 'checkbox',
        label: t('Detailed logging', 'Uitgebreide logging'),
        hint: t('Logs every message from the robot. Useful to add support for other models.', 'Logt elk bericht van de robot. Handig om andere modellen te ondersteunen.'),
        value: false,
      },
    ],
  },
]);

const modeArg = () => ({
  name: 'mode', type: 'autocomplete', title: t('Mode', 'Modus'), placeholder: t('Choose a mode', 'Kies een modus'),
});
const DAYS = [
  ['all', 'every day', 'elke dag'],
  ['monday', 'Monday', 'maandag'],
  ['tuesday', 'Tuesday', 'dinsdag'],
  ['wednesday', 'Wednesday', 'woensdag'],
  ['thursday', 'Thursday', 'donderdag'],
  ['friday', 'Friday', 'vrijdag'],
  ['saturday', 'Saturday', 'zaterdag'],
  ['sunday', 'Sunday', 'zondag'],
];
const dayArg = (withAll = true) => ({
  name: 'day',
  type: 'dropdown',
  title: t('Day', 'Dag'),
  values: DAYS.filter(([id]) => withAll || id !== 'all').map(([id, en, nl]) => ({ id, label: t(en, nl) })),
});
const onlyWith = (en, nl) => t(`Only robots with ${en}.`, `Alleen robots met ${nl}.`);
const notEvery = t('Not every model supports this.', 'Niet elk model ondersteunt dit.');

write('drivers/dolphin/driver.flow.compose.json', {
  triggers: [
    { id: 'cleaning_started', title: t('Cleaning started', 'Schoonmaak is gestart'), tokens: [{ name: 'mode', type: 'string', title: t('Mode', 'Modus'), example: 'Normaal' }] },
    { id: 'cleaning_finished', title: t('Cleaning finished', 'Schoonmaak is klaar'), tokens: [{ name: 'minutes', type: 'number', title: t('Minutes cleaned', 'Minuten schoongemaakt'), example: 150 }] },
    {
      id: 'error_occurred',
      title: t('An error occurred', 'Er is een fout opgetreden'),
      tokens: [
        { name: 'source', type: 'string', title: t('Source', 'Bron'), example: 'robot' },
        { name: 'code', type: 'number', title: t('Error code', 'Foutcode'), example: 14 },
        { name: 'description', type: 'string', title: t('Description', 'Omschrijving'), example: 'Robot vast' },
        { name: 'instructions', type: 'string', title: t('What to do', 'Wat te doen'), example: '1. Haal de stekker eruit...' },
      ],
    },
    { id: 'error_cleared', title: t('The error is resolved', 'De fout is opgelost') },
    { id: 'filter_full', title: t('Filter is (almost) full', 'Filter is (bijna) vol'), tokens: [{ name: 'percentage', type: 'number', title: t('Fill level %', 'Vulling %'), example: 80 }] },
    { id: 'power_supply_offline', title: t('Power supply went offline', 'Voeding is offline gegaan') },
    { id: 'power_supply_online', title: t('Power supply is back online', 'Voeding is weer online') },
    {
      id: 'temperature_reported',
      title: t('Water temperature reported', 'Watertemperatuur gemeld'),
      hint: onlyWith('a temperature sensor (e.g. M700)', 'een temperatuursensor (bijv. M700)'),
      tokens: [{ name: 'temperature', type: 'number', title: t('Temperature', 'Temperatuur'), example: 26 }],
    },
    {
      id: 'scheduled_not_started',
      title: t('Scheduled cycle did not start', 'Geplande ronde is niet gestart'),
      hint: t('Homey schedule: the robot is not cleaning some minutes after a planned start (see the settings).', 'Homey-schema: de robot maakt een aantal minuten na een geplande start niet schoon (zie de instellingen).'),
      tokens: [
        { name: 'time', type: 'string', title: t('Planned time', 'Geplande tijd'), example: '00:01' },
        { name: 'mode', type: 'string', title: t('Mode', 'Modus'), example: 'Normaal' },
      ],
    },
    {
      id: 'login_expired',
      title: t('Login expired', 'Inlog is verlopen'),
      hint: t('Repair the device and log in again with a new email code.', 'Herstel het apparaat en log opnieuw in met een nieuwe code per mail.'),
    },
  ],
  conditions: [
    { id: 'is_cleaning', title: t('Is !{{|not}} cleaning', 'Is !{{|niet}} aan het schoonmaken') },
    { id: 'power_supply_online', title: t('Power supply is !{{|not}} online', 'Voeding is !{{|niet}} online') },
    { id: 'has_error', title: t('Has !{{an|no}} error', 'Heeft !{{een|geen}} fout') },
    {
      id: 'schedule_enabled',
      title: t('Schedule !{{is|is not}} on for a day', 'Schema !{{staat|staat niet}} aan voor een dag'),
      titleFormatted: t('Schedule !{{is|is not}} on for [[day]]', 'Schema !{{staat|staat niet}} aan voor [[day]]'),
      args: [dayArg(false)],
    },
    { id: 'homey_schedule_today', title: t('A cycle !{{is|is not}} planned today (Homey schedule)', 'Er staat vandaag !{{een|geen}} ronde gepland (Homey-schema)') },
    { id: 'homey_schedule_paused', title: t('Homey schedule !{{is|is not}} paused', 'Homey-schema is !{{|niet}} gepauzeerd') },
    {
      id: 'mode_supported',
      title: t('Mode !{{is|is not}} supported', 'Modus !{{wordt|wordt niet}} ondersteund'),
      titleFormatted: t('Mode [[mode]] !{{is|is not}} supported', 'Modus [[mode]] !{{wordt|wordt niet}} ondersteund'),
      args: [modeArg()],
    },
  ],
  actions: [
    {
      id: 'start_cleaning',
      title: t('Start cleaning', 'Start schoonmaak'),
      titleFormatted: t('Start cleaning in [[mode]] mode for [[duration]] minutes', 'Start schoonmaak in modus [[mode]] voor [[duration]] minuten'),
      hint: t('Duration 0 uses the duration from the settings, or the cycle time of the robot.', 'Bij duur 0 geldt de duur uit de instellingen, of de eigen cyclustijd van de robot.'),
      args: [
        modeArg(),
        { name: 'duration', type: 'number', title: t('Minutes', 'Minuten'), min: 0, max: 600, step: 5, placeholder: t('0 = default', '0 = standaard') },
      ],
    },
    { id: 'stop_cleaning', title: t('Stop cleaning', 'Stop schoonmaak') },
    { id: 'pickup', title: t('Bring robot to the pickup point', 'Robot naar ophaalpunt sturen'), hint: notEvery },
    {
      id: 'set_cycle_time',
      title: t('Change duration of the current cycle', 'Duur van de huidige ronde wijzigen'),
      titleFormatted: t('Set the current cycle to [[minutes]] minutes', 'Zet de huidige ronde op [[minutes]] minuten'),
      hint: t('Only while the robot is cleaning or starting.', 'Alleen terwijl de robot schoonmaakt of opstart.'),
      args: [{ name: 'minutes', type: 'number', title: t('Minutes', 'Minuten'), min: 5, max: 600, step: 5 }],
    },
    {
      id: 'set_schedule',
      title: t('Schedule a day', 'Dag inplannen'),
      titleFormatted: t('Schedule [[day]] at [[time]] in [[mode]] mode', 'Plan [[day]] om [[time]] in modus [[mode]]'),
      hint: t('Time is the local time of the robot.', 'De tijd is de lokale tijd van de robot.'),
      args: [dayArg(true), { name: 'time', type: 'time', title: t('Time', 'Tijd') }, modeArg()],
    },
    {
      id: 'disable_schedule',
      title: t('Turn off the schedule for a day', 'Schema uitzetten voor een dag'),
      titleFormatted: t('Turn off the schedule for [[day]]', 'Zet het schema uit voor [[day]]'),
      args: [dayArg(true)],
    },
    {
      id: 'set_delay',
      title: t('Delayed start', 'Uitgestelde start'),
      titleFormatted: t('Start at [[time]] in [[mode]] mode (delayed start)', 'Start om [[time]] in modus [[mode]] (uitgestelde start)'),
      hint: notEvery,
      args: [{ name: 'time', type: 'time', title: t('Time', 'Tijd') }, modeArg()],
    },
    { id: 'cancel_delay', title: t('Cancel delayed start', 'Uitgestelde start annuleren'), hint: notEvery },
    {
      id: 'homey_schedule_set',
      title: t('Set the Homey schedule', 'Homey-schema instellen'),
      titleFormatted: t('Homey schedule: [[pattern]] at [[time]] in [[mode]] mode for [[duration]] minutes', 'Homey-schema: [[pattern]] om [[time]] in modus [[mode]] voor [[duration]] minuten'),
      hint: t('Exceptions stay as they are. Duration 0 uses the duration of the mode from the settings.', 'Uitzonderingen blijven staan. Bij duur 0 geldt de duur van de modus uit de instellingen.'),
      args: [
        {
          name: 'pattern',
          type: 'dropdown',
          title: t('Days', 'Dagen'),
          values: [
            { id: 'daily', label: t('every day', 'elke dag') },
            { id: 'mon_sat', label: t('Monday – Saturday', 'maandag – zaterdag') },
            { id: 'mon_fri', label: t('Monday – Friday', 'maandag – vrijdag') },
            { id: 'weekend', label: t('weekend', 'weekend') },
          ],
        },
        { name: 'time', type: 'time', title: t('Time', 'Tijd') },
        modeArg(),
        { name: 'duration', type: 'number', title: t('Minutes', 'Minuten'), min: 0, max: 600, step: 5, placeholder: t('0 = default', '0 = standaard') },
      ],
    },
    {
      id: 'homey_schedule_set_day',
      title: t('Plan one day in the Homey schedule', 'Eén dag inplannen in het Homey-schema'),
      hint: t('Changes one day. Duration 0 uses the duration of the mode from the settings.', 'Wijzigt één dag. Bij duur 0 geldt de duur van de modus uit de instellingen.'),
      titleFormatted: t('Homey schedule: [[day]] at [[time]] in [[mode]] mode for [[duration]] minutes', 'Homey-schema: [[day]] om [[time]] in modus [[mode]] voor [[duration]] minuten'),
      args: [
        dayArg(true),
        { name: 'time', type: 'time', title: t('Time', 'Tijd') },
        modeArg(),
        { name: 'duration', type: 'number', title: t('Minutes', 'Minuten'), min: 0, max: 600, step: 5, placeholder: t('0 = default', '0 = standaard') },
      ],
    },
    {
      id: 'homey_schedule_disable_day',
      title: t('Turn off a day in the Homey schedule', 'Dag uitzetten in het Homey-schema'),
      titleFormatted: t('Homey schedule: turn off [[day]]', 'Homey-schema: zet [[day]] uit'),
      args: [dayArg(true)],
    },
    { id: 'homey_schedule_pause', title: t('Pause the Homey schedule', 'Homey-schema pauzeren') },
    { id: 'homey_schedule_resume', title: t('Resume the Homey schedule', 'Homey-schema hervatten') },
    {
      id: 'homey_schedule_skip_next',
      title: t('Skip the next planned cycle', 'Volgende geplande ronde overslaan'),
      hint: t('Homey schedule. Only the next start is skipped; after that the schedule continues.', 'Homey-schema. Alleen de eerstvolgende start wordt overgeslagen, daarna gaat het schema gewoon door.'),
    },
    {
      id: 'homey_schedule_override_next',
      title: t('Next planned cycle in another mode', 'Volgende geplande ronde in andere modus'),
      titleFormatted: t('Next planned cycle in [[mode]] mode for [[duration]] minutes', 'Volgende geplande ronde in modus [[mode]] voor [[duration]] minuten'),
      hint: t('Homey schedule. One time only; the schedule itself does not change. Duration 0 keeps the planned duration.', 'Homey-schema. Eenmalig: het schema zelf verandert niet. Bij duur 0 blijft de geplande duur.'),
      args: [
        modeArg(),
        { name: 'duration', type: 'number', title: t('Minutes', 'Minuten'), min: 0, max: 600, step: 5, placeholder: t('0 = as planned', '0 = zoals gepland') },
      ],
    },
    { id: 'reset_filter', title: t('Reset filter indicator', 'Filterindicator resetten') },
    {
      id: 'set_led',
      title: t('Turn LED on or off', 'LED aan- of uitzetten'),
      titleFormatted: t('Turn LED [[state]]', 'Zet LED [[state]]'),
      hint: onlyWith('a LED', 'een LED'),
      args: [{ name: 'state', type: 'dropdown', title: t('State', 'Stand'), values: [{ id: 'on', label: t('on', 'aan') }, { id: 'off', label: t('off', 'uit') }] }],
    },
    {
      id: 'set_led_mode',
      title: t('Set LED mode', 'LED-modus instellen'),
      titleFormatted: t('Set LED mode to [[mode]]', 'Zet LED-modus op [[mode]]'),
      hint: onlyWith('a LED', 'een LED'),
      args: [{
        name: 'mode',
        type: 'dropdown',
        title: t('Mode', 'Modus'),
        values: [
          { id: '1', label: t('blinking', 'knipperen') },
          { id: '2', label: t('always on', 'altijd aan') },
          { id: '3', label: t('disco', 'disco') },
        ],
      }],
    },
    {
      id: 'set_led_intensity',
      title: t('Set LED brightness', 'LED-helderheid instellen'),
      titleFormatted: t('Set LED brightness to [[intensity]]', 'Zet LED-helderheid op [[intensity]]'),
      hint: onlyWith('a LED', 'een LED'),
      args: [{ name: 'intensity', type: 'range', title: t('Brightness', 'Helderheid'), min: 0, max: 1, step: 0.05, labelMultiplier: 100, labelDecimals: 0, label: '%' }],
    },
    {
      id: 'drive',
      title: t('Drive the robot manually', 'Robot handmatig besturen'),
      titleFormatted: t('Drive [[direction]]', 'Rijd [[direction]]'),
      hint: t('Manual control (joystick). Use stop or exit manual control afterwards.', 'Handmatige besturing (joystick). Gebruik daarna stop of handmatige besturing beëindigen.'),
      args: [{
        name: 'direction',
        type: 'dropdown',
        title: t('Direction', 'Richting'),
        values: [
          { id: 'forward', label: t('forward', 'vooruit') },
          { id: 'backward', label: t('backward', 'achteruit') },
          { id: 'left', label: t('left', 'naar links') },
          { id: 'right', label: t('right', 'naar rechts') },
          { id: 'stop', label: t('stop', 'stop') },
        ],
      }],
    },
    { id: 'exit_manual', title: t('Exit manual control', 'Handmatige besturing beëindigen') },
    { id: 'refresh_temperature', title: t('Measure water temperature', 'Watertemperatuur meten'), hint: onlyWith('a temperature sensor (e.g. M700)', 'een temperatuursensor (bijv. M700)') },
    { id: 'refresh_status', title: t('Refresh status', 'Status verversen') },
  ],
});

console.log('compose files written');
