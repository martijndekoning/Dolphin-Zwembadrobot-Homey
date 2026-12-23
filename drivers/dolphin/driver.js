'use strict';

const Homey = require('homey');
const {
  startEmailLogin, finishEmailLogin, fetchProfile, fetchRobotDetails, WrongCodeError,
} = require('../../lib/MaytronicsApi');
const { modeName, MODES } = require('../../lib/texts');

class DolphinDriver extends Homey.Driver {
  async onInit() {
    this._registerFlowCards();
    this.log('Dolphin driver initialized');
  }

  /** Shared email + code handlers for pairing and repair. */
  _registerLoginHandlers(session, onLoggedIn, initialEmail) {
    let email = initialEmail || null;
    let cognitoSession = null;

    session.setHandler('get_email', async () => email);

    session.setHandler('send_code', async (data) => {
      email = String((data && data.email) || '').trim().toLowerCase();
      if (!email) throw new Error(this.homey.__('errors.no_email'));
      try {
        cognitoSession = await startEmailLogin(email);
      } catch (err) {
        this.error('send_code failed:', err.message);
        throw new Error(this.homey.__('errors.send_code_failed'));
      }
      return true;
    });

    session.setHandler('verify_code', async (data) => {
      if (!cognitoSession) throw new Error(this.homey.__('errors.request_code_first'));
      let tokens;
      try {
        tokens = await finishEmailLogin(email, cognitoSession, data && data.code);
      } catch (err) {
        if (err instanceof WrongCodeError) {
          cognitoSession = err.session;
          throw new Error(this.homey.__('errors.wrong_code'));
        }
        this.error('verify_code failed:', err.message);
        cognitoSession = null;
        throw new Error(this.homey.__('errors.code_expired'));
      }
      return onLoggedIn(email, tokens);
    });
  }

  async onPair(session) {
    let found = null;

    this._registerLoginHandlers(session, async (email, tokens) => {
      const profile = await fetchProfile(tokens.idToken);
      const details = await fetchRobotDetails(tokens.idToken, profile.Sernum);
      found = { email, tokens, profile, details };
      return { done: false };
    });

    session.setHandler('list_devices', async () => {
      if (!found) return [];
      const { email, tokens, profile, details } = found;
      const name = profile.MyRobotName || details.MyRobotName || details.PARTDES || 'Dolphin';
      return [{
        name,
        data: { id: profile.eSERNUM },
        store: {
          email,
          idToken: tokens.idToken,
          refreshToken: tokens.refreshToken,
          idTokenExpiresAt: tokens.idTokenExpiresAt,
          serial: profile.Sernum,
          motorUnitSerial: profile.eSERNUM,
          robotFamily: details.RobotFamily || null,
        },
        settings: {
          product: String(details.PARTDES || details.PARTNAME || ''),
          email,
        },
      }];
    });
  }

  async onRepair(session, device) {
    this._registerLoginHandlers(session, async (email, tokens) => {
      const profile = await fetchProfile(tokens.idToken);
      if (profile.eSERNUM !== device.getData().id) {
        throw new Error(this.homey.__('errors.other_robot'));
      }
      await device.applyNewLogin(email, tokens, profile);
      return { done: true };
    }, device.getStoreValue('email'));
  }

  _registerFlowCards() {
    const cards = this.homey.flow;
    const lang = this.homey.i18n.getLanguage() === 'nl' ? 'nl' : 'en';

    this.cleaningStarted = cards.getDeviceTriggerCard('cleaning_started');
    this.cleaningFinished = cards.getDeviceTriggerCard('cleaning_finished');
    this.errorOccurred = cards.getDeviceTriggerCard('error_occurred');
    this.errorCleared = cards.getDeviceTriggerCard('error_cleared');
    this.filterFull = cards.getDeviceTriggerCard('filter_full');
    this.powerSupplyOffline = cards.getDeviceTriggerCard('power_supply_offline');
    this.powerSupplyOnline = cards.getDeviceTriggerCard('power_supply_online');
    this.temperatureReported = cards.getDeviceTriggerCard('temperature_reported');
    this.loginExpired = cards.getDeviceTriggerCard('login_expired');
    this.scheduledNotStarted = cards.getDeviceTriggerCard('scheduled_not_started');

    // Mode lists show only the modes this robot supports
    const modeAutocomplete = async (query, { device }) => {
      const q = String(query || '').toLowerCase();
      return device.supportedModes()
        .map((id) => ({ id, name: modeName(id, lang) }))
        .filter((m) => !q || m.name.toLowerCase().includes(q) || m.id.includes(q));
    };
    const modeId = (mode) => (mode && typeof mode === 'object' ? mode.id : mode);

    const condition = (id, fn) => cards.getConditionCard(id).registerRunListener(fn);
    const action = (id, fn) => cards.getActionCard(id).registerRunListener(fn);

    condition('is_cleaning', ({ device }) => device.isCleaning());
    condition('power_supply_online', ({ device }) => device.isPowerSupplyOnline());
    condition('has_error', ({ device }) => device.hasError());
    condition('schedule_enabled', ({ device, day }) => device.isScheduleEnabled(day));
    condition('homey_schedule_today', ({ device }) => device.isHomeyCyclePlannedToday());
    condition('homey_schedule_paused', ({ device }) => Boolean(device.getSetting('hs_paused')));
    condition('mode_supported', ({ device, mode }) => device.supportedModes().includes(modeId(mode)))
      .registerArgumentAutocompleteListener('mode', async (query) => Object.keys(MODES)
        .filter((id) => id !== 'pickup')
        .map((id) => ({ id, name: modeName(id, lang) }))
        .filter((m) => !query || m.name.toLowerCase().includes(String(query).toLowerCase())));

    action('start_cleaning', ({ device, mode, duration }) => device.startCleaning(modeId(mode), duration))
      .registerArgumentAutocompleteListener('mode', modeAutocomplete);
    action('stop_cleaning', ({ device }) => device.stopCleaning());
    action('pickup', ({ device }) => device.pickup());
    action('set_cycle_time', ({ device, minutes }) => device.setCycleTime(minutes));
    action('set_schedule', ({ device, day, time, mode }) => device.setSchedule(day, time, modeId(mode)))
      .registerArgumentAutocompleteListener('mode', modeAutocomplete);
    action('disable_schedule', ({ device, day }) => device.disableSchedule(day));
    action('set_delay', ({ device, time, mode }) => device.setDelay(time, modeId(mode)))
      .registerArgumentAutocompleteListener('mode', modeAutocomplete);
    action('cancel_delay', ({ device }) => device.cancelDelay());
    action('homey_schedule_set_day', ({ device, day, time, mode, duration }) => device.setHomeyScheduleDay(day, time, modeId(mode), duration))
      .registerArgumentAutocompleteListener('mode', modeAutocomplete);
    action('homey_schedule_set', ({ device, pattern, time, mode, duration }) => device.setHomeySchedule(pattern, time, modeId(mode), duration))
      .registerArgumentAutocompleteListener('mode', modeAutocomplete);
    action('homey_schedule_disable_day', ({ device, day }) => device.disableHomeyScheduleDay(day));
    action('homey_schedule_pause', ({ device }) => device.setHomeySchedulePaused(true));
    action('homey_schedule_resume', ({ device }) => device.setHomeySchedulePaused(false));
    action('homey_schedule_skip_next', ({ device }) => device.skipNextHomeyCycle());
    action('homey_schedule_override_next', ({ device, mode, duration }) => device.overrideNextHomeyCycle(modeId(mode), duration))
      .registerArgumentAutocompleteListener('mode', modeAutocomplete);
    action('reset_filter', ({ device }) => device.resetFilter());
    action('set_led', ({ device, state }) => device.setLed({ ledEnable: state === 'on' }));
    action('set_led_mode', ({ device, mode }) => device.setLed({ ledEnable: true, ledMode: Number(mode) }));
    action('set_led_intensity', ({ device, intensity }) => device.setLed({ ledIntensity: Math.round(Number(intensity) * 100) }));
    action('drive', ({ device, direction }) => device.drive(direction));
    action('exit_manual', ({ device }) => device.exitManual());
    action('refresh_temperature', ({ device }) => device.refreshTemperature());
    action('refresh_status', ({ device }) => device.refreshStatus());
  }
}

module.exports = DolphinDriver;
