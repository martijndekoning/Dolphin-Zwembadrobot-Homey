'use strict';

const crypto = require('crypto');
const Homey = require('homey');
const { MaytronicsSession, ReauthRequiredError } = require('../../lib/MaytronicsApi');
const { DolphinMqtt } = require('../../lib/DolphinMqtt');
const S = require('../../lib/robotState');
const { errorText, errorInstructions, modeName } = require('../../lib/texts');

const POLL_INTERVAL_MS = 60 * 1000;
// AWS IoT credentials last about 2 hours; renew a little earlier
const CREDENTIALS_RENEW_MS = 100 * 60 * 1000;
const RETRY_MIN_MS = 60 * 1000;
const RETRY_MAX_MS = 15 * 60 * 1000;
// The robot only accepts a cycle time once it has started up
const CYCLE_TIME_WINDOW_MS = 60 * 1000;
// Automatic temperature requests, like the Home Assistant integration
const TEMPERATURE_INTERVAL_MS = 10 * 60 * 1000;
// Robot details and supported modes rarely change
const DETAILS_REFRESH_MS = 24 * 60 * 60 * 1000;

class DolphinDevice extends Homey.Device {
  async onInit() {
    this._timers = {};
    this._retryDelay = RETRY_MIN_MS;
    this._reported = {};
    this._prev = {};
    this._pendingCycleTime = null;
    this._lastTemperatureRequest = 0;
    this._lastDetailsFetch = 0;
    this._lang = this.homey.i18n.getLanguage() === 'nl' ? 'nl' : 'en';

    if (!this.getStoreValue('clientId')) {
      await this.setStoreValue('clientId', `homey-${crypto.randomUUID()}`);
    }
    await this._migrateCapabilities();

    this.session = new MaytronicsSession(
      {
        idToken: this.getStoreValue('idToken'),
        refreshToken: this.getStoreValue('refreshToken'),
        idTokenExpiresAt: this.getStoreValue('idTokenExpiresAt'),
      },
      (tokens) => this._storeTokens(tokens),
    );

    this.mqtt = new DolphinMqtt({
      motorUnitSerial: this.getStoreValue('motorUnitSerial') || this.getData().id,
      serial: this.getStoreValue('serial'),
      clientId: this.getStoreValue('clientId'),
      log: (...args) => this.log(...args),
    });
    this.mqtt.debug = Boolean(this.getSetting('debug_logging'));
    this.mqtt.on('connected', () => {
      this._retryDelay = RETRY_MIN_MS;
      this.setAvailable().catch(this.error);
    });
    this.mqtt.on('error', (err) => this.log('MQTT error:', err.message));
    this.mqtt.on('state', (reported) => this._onState(reported).catch(this.error));
    this.mqtt.on('dynamic', (type, content) => this._onDynamic(type, content).catch(this.error));

    this.setSettings({ email: this.getStoreValue('email') || '' }).catch(this.error);

    this.registerCapabilityListener('onoff', async (value) => {
      if (value) await this.startCleaning(this.getSetting('default_mode') || 'all');
      else await this.stopCleaning();
    });
    if (this.hasCapability('dolphin_led')) this._registerLedListener();

    this._cleaningLog = await this._getInsightsLog().catch((err) => {
      this.error('Insights log unavailable:', err.message);
      return null;
    });

    await this.setUnavailable(this.homey.__('errors.connecting')).catch(this.error);
    this._connect();

    this._timers.poll = this.homey.setInterval(() => {
      if (this.mqtt.connected) {
        try { this.mqtt.requestState(); } catch (err) { this.error(err.message); }
      }
      // Keep the countdown and the next-cycle text moving between updates
      this._updateClock().catch(this.error);
    }, POLL_INTERVAL_MS);
  }

  /** Add capabilities that newer versions of the app introduced. */
  async _migrateCapabilities() {
    const wanted = this.driver.manifest.capabilities || [];
    for (const cap of wanted) {
      if (!this.hasCapability(cap)) {
        await this.addCapability(cap).catch(this.error);
      }
    }
  }

  async _getInsightsLog() {
    const id = `cleaning_minutes_${this.getData().id}`.replace(/[^a-zA-Z0-9_]/g, '_');
    try {
      return await this.homey.insights.getLog(id);
    } catch (err) {
      return this.homey.insights.createLog(id, {
        title: { en: `Minutes cleaned (${this.getName()})`, nl: `Minuten schoongemaakt (${this.getName()})` },
        type: 'number',
        units: 'min',
        decimals: 0,
      });
    }
  }

  async onSettings({ newSettings, changedKeys }) {
    if (changedKeys.includes('debug_logging')) {
      this.mqtt.debug = Boolean(newSettings.debug_logging);
      this.mqtt._loggedFullShadow = false;
      if (this.mqtt.debug && this.mqtt.connected) this.mqtt.requestState();
    }
  }

  async _storeTokens(tokens) {
    await this.setStoreValue('idToken', tokens.idToken);
    await this.setStoreValue('refreshToken', tokens.refreshToken);
    await this.setStoreValue('idTokenExpiresAt', tokens.idTokenExpiresAt);
  }

  /** Get AWS credentials and (re)connect MQTT; renews itself. */
  async _connect() {
    this.homey.clearTimeout(this._timers.connect);
    try {
      const credentials = await this.session.fetchAwsCredentials();
      this.mqtt.connect(credentials);
      this._timers.connect = this.homey.setTimeout(() => this._connect(), CREDENTIALS_RENEW_MS);
      this._refreshDetails().catch((err) => this.error('Details failed:', err.message));
    } catch (err) {
      if (err instanceof ReauthRequiredError) {
        this.log('Login expired:', err.message);
        this.mqtt.disconnect();
        await this.setUnavailable(this.homey.__('errors.login_expired')).catch(this.error);
        // Tell the user once per expiry, also without a Flow on the trigger
        if (!this.getStoreValue('loginExpiredNotified')) {
          await this.setStoreValue('loginExpiredNotified', true).catch(this.error);
          this._notify(this.homey.__('notifications.login_expired', { name: this.getName() }));
          this.driver.loginExpired.trigger(this).catch(this.error);
        }
        return;
      }
      this.error('Connect failed, retrying:', err.message);
      if (!this.mqtt.connected) {
        await this.setUnavailable(err.message).catch(this.error);
      }
      this._timers.connect = this.homey.setTimeout(() => this._connect(), this._retryDelay);
      this._retryDelay = Math.min(this._retryDelay * 2, RETRY_MAX_MS);
    }
  }

  /** Model name, family (M700 has a thermometer) and supported clean modes. */
  async _refreshDetails() {
    if (Date.now() - this._lastDetailsFetch < DETAILS_REFRESH_MS) return;
    this._lastDetailsFetch = Date.now();
    const serial = this.getStoreValue('serial');
    if (!serial) return;

    const details = await this.session.fetchRobotDetails(serial);
    if (details.RobotFamily) await this.setStoreValue('robotFamily', details.RobotFamily);
    const product = String(details.PARTDES || details.PARTNAME || '');
    if (product) await this._setSettingIfChanged('product', product);

    const modes = await this.session.fetchCleanModes(serial);
    await this.setStoreValue('apiModes', modes || null);
    await this._updateModeSetting();
  }

  /** Called by the driver after a successful repair. */
  async applyNewLogin(email, tokens, profile) {
    await this.setStoreValue('email', email);
    await this.setStoreValue('serial', profile.Sernum);
    await this._storeTokens(tokens);
    this.session.tokens = { ...tokens };
    await this.setStoreValue('loginExpiredNotified', false);
    this.mqtt.serial = profile.Sernum;
    await this.setSettings({ email }).catch(this.error);
    this._retryDelay = RETRY_MIN_MS;
    this._lastDetailsFetch = 0;
    await this.setUnavailable(this.homey.__('errors.connecting')).catch(this.error);
    this._connect();
  }

  async _setSettingIfChanged(key, value) {
    const text = value === null || value === undefined ? '' : String(value);
    if (this.getSetting(key) !== text) {
      await this.setSettings({ [key]: text }).catch(this.error);
    }
  }

  async _setCap(cap, value) {
    if (!this.hasCapability(cap)) return;
    if (this.getCapabilityValue(cap) !== value) {
      await this.setCapabilityValue(cap, value).catch((err) => this.error(`${cap}:`, err.message));
    }
  }

  supportedModes() {
    return S.supportedModes(this._reported, this.getStoreValue('apiModes'));
  }

  async _updateModeSetting() {
    const modes = this.supportedModes().map((m) => modeName(m, this._lang)).join(', ');
    await this._setSettingIfChanged('modes_supported', modes);
  }

  async _onState(reported) {
    this._reported = reported;
    const lang = this._lang;
    const status = S.calculateStatus(reported);
    const cleaning = S.isCleaningStatus(status);
    const mode = S.cleanMode(reported);
    const filter = S.filterStatus(reported);
    const robotError = S.currentError(reported, 'robotError');
    const pwsError = S.currentError(reported, 'pwsError');
    const errors = [];
    if (S.isErrorCode(robotError)) errors.push({ source: 'robot', code: robotError });
    if (S.isErrorCode(pwsError)) errors.push({ source: 'power_supply', code: pwsError });
    const hasError = status === 'error' || errors.length > 0;
    const errorDescription = errors.length
      ? errors.map((e) => `${errorText(e.code, lang)} (${e.code})`).join(', ')
      : (lang === 'nl' ? 'Geen' : 'None');
    const sys = reported.systemState || {};
    const connected = (reported.isConnected || {}).connected;
    const offline = connected === false;

    await this._setCap('dolphin_status', status);
    await this._setCap('onoff', cleaning);
    await this._setCap('dolphin_clean_mode', mode);
    await this._setCap('dolphin_filter', filter.id);
    await this._setCap('alarm_generic', hasError);
    await this._setCap('dolphin_error', errorDescription);
    await this._setCap('dolphin_offline', offline);
    if (typeof (reported.debug || {}).WIFI_RSSI === 'number') {
      await this._setCap('dolphin_rssi', reported.debug.WIFI_RSSI);
    }
    if (typeof sys.rTurnOnCount === 'number') await this._setCap('dolphin_cycle_count', sys.rTurnOnCount);
    await this._updateClock();
    await this._updateLed(reported);
    await this._updateInfoSettings(reported);

    if (offline) {
      this.setWarning(this.homey.__('errors.power_supply_offline')).catch(this.error);
    } else {
      this.unsetWarning().catch(this.error);
    }

    // Send the requested cycle time once the robot is starting up
    if (this._pendingCycleTime && sys.robotState === 'init') {
      const { minutes, at } = this._pendingCycleTime;
      this._pendingCycleTime = null;
      if (Date.now() - at <= CYCLE_TIME_WINDOW_MS) {
        try { this.mqtt.setCycleTime(minutes); } catch (err) { this.error(err.message); }
      }
    }

    this._maybeRequestTemperature();

    // Flow triggers, only on changes after the first state we saw
    const prev = this._prev;
    if (prev.cleaning !== undefined) {
      const d = this.driver;
      if (cleaning && !prev.cleaning) {
        this._cycle = { mode, errors: [] };
        d.cleaningStarted.trigger(this, { mode: modeName(mode, lang) }).catch(this.error);
        if (this.getSetting('timeline') === 'both') {
          this._notify(S.cycleStartText(reported, { name: this.getName(), mode }, lang));
        }
      }
      if (!cleaning && prev.cleaning) {
        const minutes = S.minutesCleaned(reported);
        d.cleaningFinished.trigger(this, { minutes }).catch(this.error);
        if (this._cleaningLog && minutes > 0) this._cleaningLog.createEntry(minutes).catch(this.error);
        const cycle = this._cycle || { mode: prev.mode || mode, errors: [] };
        if ((this.getSetting('timeline') || 'end') !== 'off') {
          this._notify(S.cycleEndText(reported, { name: this.getName(), mode: cycle.mode, errors: cycle.errors }, lang));
        }
        this._cycle = null;
      }
      const isFull = ['almost_full', 'full'].includes(filter.id);
      if (isFull && !['almost_full', 'full'].includes(prev.filter)) {
        d.filterFull.trigger(this, { percentage: filter.percentage || 0 }).catch(this.error);
      }
      for (const e of errors) {
        if (e.code !== prev[e.source]) {
          const text = errorText(e.code, lang);
          if (this._cycle) this._cycle.errors.push({ source: e.source, code: e.code, text });
          if (this.getSetting('timeline_errors') !== false) {
            const what = e.source === 'robot' ? 'robot' : (lang === 'nl' ? 'voeding' : 'power supply');
            this._notify(`**${this.getName()}**: ${lang === 'nl' ? 'fout' : 'error'} ${what}: ${text} (${e.code})`);
          }
          d.errorOccurred.trigger(this, {
            source: e.source,
            code: e.code,
            description: errorText(e.code, lang),
            instructions: errorInstructions(e.code, lang),
          }).catch(this.error);
        }
      }
      if (!hasError && prev.hasError) d.errorCleared.trigger(this).catch(this.error);
      if (offline && prev.offline === false) d.powerSupplyOffline.trigger(this).catch(this.error);
      if (!offline && prev.offline === true) d.powerSupplyOnline.trigger(this).catch(this.error);
    }
    this._prev = {
      cleaning,
      mode,
      filter: filter.id,
      robot: S.isErrorCode(robotError) ? robotError : 0,
      power_supply: S.isErrorCode(pwsError) ? pwsError : 0,
      hasError,
      offline,
    };
  }

  _notify(excerpt) {
    this.homey.notifications.createNotification({ excerpt })
      .catch((err) => this.error('Notification failed:', err.message));
  }

  /** Values that change with time: minutes left and the next cycle. */
  async _updateClock() {
    await this._setCap('dolphin_time_left', S.minutesLeft(this._reported));
    const next = S.nextCycle(this._reported, this._lang);
    await this._setCap('dolphin_next_cycle', next ? next.text : (this._lang === 'nl' ? 'Niets gepland' : 'Nothing planned'));
  }

  async _updateLed(reported) {
    if (!this.mqtt.hasLed()) return;
    if (!this.hasCapability('dolphin_led')) {
      await this.addCapability('dolphin_led').catch(this.error);
      this._registerLedListener();
    }
    await this._setCap('dolphin_led', Boolean(reported.led.ledEnable));
  }

  _registerLedListener() {
    if (this._ledListener) return;
    this._ledListener = true;
    this.registerCapabilityListener('dolphin_led', (value) => this.setLed({ ledEnable: Boolean(value) }));
  }

  async _updateInfoSettings(reported) {
    const versions = reported.versions || {};
    const robotV = versions.robotVersion || {};
    const pwsV = versions.pwsVersion || {};
    await this._setSettingIfChanged('robot_type', (reported.systemState || {}).robotType || '');
    await this._setSettingIfChanged('fw_robot', [robotV.muSwVersion, robotV.muHwVersion && `hw ${robotV.muHwVersion}`].filter(Boolean).join(' '));
    await this._setSettingIfChanged('fw_pws', [pwsV.pwsSwVersion, pwsV.pwsHwVersion && `hw ${pwsV.pwsHwVersion}`].filter(Boolean).join(' '));
    await this._setSettingIfChanged('wifi_name', (reported.wifi || {}).netName || '');
    await this._setSettingIfChanged('schedule_summary', S.scheduleSummary(reported, this._lang) || (this._lang === 'nl' ? 'Uit' : 'Off'));
    await this._updateModeSetting();
  }

  _canMeasureTemperature() {
    return this.getStoreValue('robotFamily') === 'M700' || this.hasCapability('measure_temperature');
  }

  _maybeRequestTemperature() {
    if (!this._canMeasureTemperature() || !this.mqtt.connected) return;
    if (Date.now() - this._lastTemperatureRequest < TEMPERATURE_INTERVAL_MS) return;
    this._lastTemperatureRequest = Date.now();
    try { this.mqtt.requestTemperature(); } catch (err) { this.error(err.message); }
  }

  async _onDynamic(type, content) {
    if (type !== 'iotResponse' || !content || typeof content !== 'object') return;
    const temperature = Number(content.temperature);
    if (content.temperature === undefined || content.temperature === null || Number.isNaN(temperature)) return;
    if (!this.hasCapability('measure_temperature')) {
      await this.addCapability('measure_temperature').catch(this.error);
    }
    await this._setCap('measure_temperature', temperature);
    this.driver.temperatureReported.trigger(this, { temperature }).catch(this.error);
  }

  _requireConnection() {
    if (!this.mqtt.connected) throw new Error(this.homey.__('errors.not_connected'));
  }

  _requireMode(mode) {
    if (!this.mqtt.supportsMode(mode)) {
      throw new Error(this.homey.__('errors.mode_unsupported', { mode: modeName(mode, this._lang) }));
    }
  }

  // ---- Flow and capability actions ----

  isCleaning() {
    return S.isCleaningStatus(S.calculateStatus(this._reported));
  }

  isPowerSupplyOnline() {
    return (this._reported.isConnected || {}).connected !== false;
  }

  hasError() {
    return Boolean(this.getCapabilityValue('alarm_generic'));
  }

  isScheduleEnabled(day) {
    return Boolean(S.daySchedule(this._reported, day));
  }

  async startCleaning(mode, duration) {
    this._requireConnection();
    this._requireMode(mode);
    this.mqtt.startCleaning(mode);
    let minutes = Number(duration) || 0;
    if (!minutes) minutes = Number(this.getSetting(`duration_${mode}`)) || 0;
    this._pendingCycleTime = minutes > 0 ? { minutes, at: Date.now() } : null;
  }

  async stopCleaning() {
    this._requireConnection();
    this._pendingCycleTime = null;
    this.mqtt.stop();
  }

  async pickup() {
    await this.startCleaning('pickup');
  }

  async setCycleTime(minutes) {
    this._requireConnection();
    if (!this.isCleaning()) throw new Error(this.homey.__('errors.not_cleaning'));
    this._pendingCycleTime = null;
    this.mqtt.setCycleTime(Math.round(Number(minutes)));
  }

  async setSchedule(day, time, mode) {
    this._requireConnection();
    this._requireMode(mode);
    this.mqtt.setSchedule(day, true, mode, time);
  }

  async disableSchedule(day) {
    this._requireConnection();
    const keepMode = day === 'all' ? 'all' : ((S.daySchedule(this._reported, day) || {}).mode || 'all');
    this.mqtt.setSchedule(day, false, keepMode, null);
  }

  async setDelay(time, mode) {
    this._requireConnection();
    if (!this.mqtt.supportsDelay()) throw new Error(this.homey.__('errors.delay_unsupported'));
    this._requireMode(mode);
    this.mqtt.setDelay(true, mode, time);
  }

  async cancelDelay() {
    this._requireConnection();
    if (!this.mqtt.supportsDelay()) throw new Error(this.homey.__('errors.delay_unsupported'));
    this.mqtt.setDelay(false, 'all', null);
  }

  async resetFilter() {
    this._requireConnection();
    this.mqtt.resetFilterIndicator();
  }

  async setLed(changes) {
    this._requireConnection();
    if (!this.mqtt.hasLed()) throw new Error(this.homey.__('errors.no_led'));
    this.mqtt.setLed(changes);
  }

  async drive(direction) {
    this._requireConnection();
    this.mqtt.drive(direction);
  }

  async exitManual() {
    this._requireConnection();
    this.mqtt.exitManual();
  }

  async refreshTemperature() {
    this._requireConnection();
    this._lastTemperatureRequest = Date.now();
    this.mqtt.requestTemperature();
  }

  async refreshStatus() {
    this._requireConnection();
    this.mqtt.requestState();
  }

  _stop() {
    Object.values(this._timers).forEach((t) => {
      this.homey.clearTimeout(t);
      this.homey.clearInterval(t);
    });
    this._timers = {};
    if (this.mqtt) this.mqtt.disconnect();
  }

  async onUninit() {
    this._stop();
  }

  async onDeleted() {
    this._stop();
  }
}

module.exports = DolphinDevice;
