'use strict';

/**
 * AWS IoT connection for one Dolphin robot: MQTT over a SigV4-signed
 * websocket, using the temporary credentials from getToken.
 * State comes from the robot's device shadow; commands are written to the
 * shadow's "desired" state. Manual driving and temperature requests go over
 * the robot's dynamic topic.
 */

const crypto = require('crypto');
const { EventEmitter } = require('events');
const mqtt = require('../vendor/mqtt'); // bundled mqtt.js (esbuild) to keep the app small

const AWS_REGION = 'eu-west-1';
const AWS_IOT_HOST = `a12rqfdx55bdbv-ats.iot.${AWS_REGION}.amazonaws.com`;
const SERVICE = 'iotdevicegateway';

// The robot's schedule uses 255 for "no time"
const NO_TIME = 255;
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function sha256(data) {
  return crypto.createHash('sha256').update(data, 'utf8').digest('hex');
}

function hmac(key, data) {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function rfc3986(str) {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** Presigned wss:// URL for AWS IoT (session token is appended after signing). */
function signedIotUrl({ AccessKeyId, SecretAccessKey, Token }) {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, ''); // YYYYMMDDTHHMMSSZ
  const dateStamp = amzDate.slice(0, 8);
  const scope = `${dateStamp}/${AWS_REGION}/${SERVICE}/aws4_request`;

  const query = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${AccessKeyId}/${scope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-SignedHeaders', 'host'],
  ].map(([k, v]) => `${k}=${rfc3986(v)}`).join('&');

  const canonicalRequest = ['GET', '/mqtt', query, `host:${AWS_IOT_HOST}\n`, 'host', sha256('')].join('\n');
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonicalRequest)].join('\n');

  const kDate = hmac(`AWS4${SecretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, AWS_REGION);
  const kService = hmac(kRegion, SERVICE);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  let url = `wss://${AWS_IOT_HOST}/mqtt?${query}&X-Amz-Signature=${signature}`;
  if (Token) url += `&X-Amz-Security-Token=${rfc3986(Token)}`;
  return url;
}

function isObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

/** "HH:mm" to { hours, minutes }. */
function parseTime(text) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(text || '').trim());
  if (!match) throw new Error(`Invalid time "${text}", use HH:mm`);
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) throw new Error(`Invalid time "${text}"`);
  return { hours, minutes };
}

/** Schedule entry as the robot expects it (same as the app and Home Assistant). */
function scheduleEntry(enabled, mode, time) {
  const { hours, minutes } = enabled ? parseTime(time) : { hours: NO_TIME, minutes: NO_TIME };
  return { isEnabled: Boolean(enabled), cleaningMode: { mode: mode || 'all' }, time: { hours, minutes } };
}

/**
 * Events: 'connected', 'disconnected', 'state' (full reported state),
 * 'dynamic' (type, content), 'error' (Error).
 */
class DolphinMqtt extends EventEmitter {
  constructor({ motorUnitSerial, serial, clientId, log }) {
    super();
    this.motorUnitSerial = motorUnitSerial;
    this.serial = serial;
    this.clientId = clientId;
    this.log = log || (() => {});
    this.debug = false;
    this.credentials = null;
    this.client = null;
    this.reported = {};
    this.dynamicTopic = `Maytronics/${motorUnitSerial}/main`;
    this._subscribedDynamic = null;

    const shadow = `$aws/things/${motorUnitSerial}/shadow`;
    this.topics = {
      shadowAll: `${shadow}/#`,
      get: `${shadow}/get`,
      getAccepted: `${shadow}/get/accepted`,
      update: `${shadow}/update`,
      updateAccepted: `${shadow}/update/accepted`,
    };
  }

  get connected() {
    return Boolean(this.client && this.client.connected);
  }

  /** Connect, or reconnect with new credentials. */
  connect(credentials) {
    this.credentials = credentials;
    this.disconnect();

    const client = mqtt.connect(signedIotUrl(credentials), {
      clientId: this.clientId,
      protocolVersion: 4,
      keepalive: 30,
      clean: true,
      reconnectPeriod: 15000,
      connectTimeout: 30000,
      // Sign again on every reconnect, so a reconnect gets a fresh signature
      transformWsUrl: () => signedIotUrl(this.credentials),
    });
    this.client = client;
    this._subscribedDynamic = null;

    client.on('connect', () => {
      this.log('AWS IoT connected');
      this._subscribedDynamic = null;
      client.subscribe(this.topics.shadowAll, { qos: 0 }, (err) => {
        if (err) this.emit('error', err);
        else this.requestState();
      });
      this._subscribeDynamic();
      this.emit('connected');
    });
    client.on('close', () => this.emit('disconnected'));
    client.on('error', (err) => this.emit('error', err));
    client.on('message', (topic, payload) => this._onMessage(topic, payload));
  }

  disconnect() {
    if (this.client) {
      this.client.removeAllListeners();
      this.client.on('error', () => {});
      this.client.end(true);
      this.client = null;
    }
  }

  /** The shadow names the robot's dynamic topic; fall back to the usual one. */
  _subscribeDynamic() {
    const topics = Array.isArray(this.reported.dynamicTopics) ? this.reported.dynamicTopics : [];
    const topic = topics.find((x) => typeof x === 'string') || this.dynamicTopic;
    if (!this.connected || this._subscribedDynamic === topic) return;
    this.dynamicTopic = topic;
    this._subscribedDynamic = topic;
    this.client.subscribe(topic, { qos: 0 }, (err) => {
      if (err) {
        this._subscribedDynamic = null;
        this.log(`Could not subscribe to ${topic}: ${err.message}`);
      }
    });
  }

  requestState() {
    this._publish(this.topics.get, '');
  }

  _onMessage(topic, payload) {
    const text = payload.toString('utf8');
    if (this.debug) {
      const short = topic.split('/shadow/')[1] || topic;
      let body = text.slice(0, 1500);
      if (short === 'get/accepted') {
        body = this._loggedFullShadow ? `(${text.length} bytes)` : text.slice(0, 6000);
        this._loggedFullShadow = true;
      }
      if (short !== 'get') this.log(`MQTT ${short}: ${body}`);
    }
    if (topic.endsWith('/rejected')) {
      this.log(`Rejected on ${topic}: ${text}`);
      return;
    }

    let data;
    try {
      data = text ? JSON.parse(text) : {};
    } catch (err) {
      if (topic !== this.topics.get) this.log(`Unparsable message on ${topic}`);
      return;
    }

    if (topic === this.dynamicTopic) {
      this._onDynamic(data);
      return;
    }
    if (topic !== this.topics.getAccepted && topic !== this.topics.updateAccepted) return;

    const reported = (data.state && data.state.reported) || {};
    for (const [key, value] of Object.entries(reported)) {
      if (value === null || value === undefined) continue;
      if (isObject(value) && isObject(this.reported[key])) {
        this.reported[key] = { ...this.reported[key], ...value };
      } else {
        this.reported[key] = value;
      }
    }

    if (topic === this.topics.getAccepted) {
      this._subscribeDynamic();
      const desired = (data.state && data.state.desired) || {};
      const desiredText = JSON.stringify(desired);
      if (this.debug && desiredText !== this._lastDesiredText) {
        this.log(`Pending desired: ${desiredText.slice(0, 1500)}`);
      }
      this._lastDesiredText = desiredText;
      this._clearUnsupportedDesired(desired);
    }
    this.emit('state', this.reported, reported, topic === this.topics.updateAccepted);
  }

  /** Messages on the dynamic topic: joystick echoes and temperature answers. */
  _onDynamic(message) {
    if (!isObject(message)) return;
    const { type } = message;
    // Our own requests echo back; only answers from the robot matter
    if (type === 'pwsRequest') return;
    this.emit('dynamic', type, message.content, message);
  }

  /** False when the robot's featureEn marks this feature or mode as disabled. */
  supportsMode(mode) {
    const features = isObject(this.reported.featureEn) ? this.reported.featureEn : {};
    return features[mode] !== 'disable';
  }

  supportsDelay() {
    return this.supportsMode('delay');
  }

  /** True when the robot reports LED settings; models without a LED have none. */
  hasLed() {
    return isObject(this.reported.led);
  }

  /**
   * The shadow keeps a desired command until the robot reports it, and resends
   * it whenever the robot reconnects. Remove commands this robot can't carry
   * out, so they don't linger.
   */
  _clearUnsupportedDesired(desired) {
    const clear = {};
    const mode = isObject(desired.cleaningMode) ? desired.cleaningMode.mode : null;
    if (mode && !this.supportsMode(mode)) clear.cleaningMode = null;
    if (desired.led && !this.hasLed()) clear.led = null;
    if (desired.delay && !this.supportsDelay()) clear.delay = null;
    const features = isObject(this.reported.featureEn) ? this.reported.featureEn : {};
    if (desired.filterBagIndication && features.fbiLED === 'disable') clear.filterBagIndication = null;

    if (Object.keys(clear).length > 0) {
      this.log(`Clearing unsupported pending commands: ${Object.keys(clear).join(', ')}`);
      try {
        this.sendDesired(clear);
      } catch (err) {
        this.log(`Could not clear pending commands: ${err.message}`);
      }
    }
  }

  _publish(topic, data) {
    if (!this.connected) throw new Error('Not connected to the robot (AWS IoT)');
    const payload = typeof data === 'string' ? data : JSON.stringify(data);
    this.client.publish(topic, payload, { qos: 0 });
  }

  /** Write to the shadow's desired state. */
  sendDesired(desired) {
    this.log(`Desired: ${JSON.stringify(desired)}`);
    this._publish(this.topics.update, { state: { desired } });
  }

  /** Send a request on the dynamic topic (joystick, temperature). */
  sendDynamic(description, payload) {
    const message = { ...payload, type: 'pwsRequest', description };
    this.log(`Dynamic: ${JSON.stringify(message)}`);
    this._publish(this.dynamicTopic, message);
  }

  startCleaning(mode) {
    this.sendDesired({ cleaningMode: { mode } });
  }

  setCycleTime(minutes) {
    this.sendDesired({ cycleInfo: { cycleTime: minutes } });
  }

  stop() {
    this.sendDesired({ systemState: { pwsState: 'off' } });
  }

  resetFilterIndicator() {
    this.sendDesired({ filterBagIndication: { resetFbi: true } });
  }

  setLed(changes) {
    const current = isObject(this.reported.led) ? this.reported.led : {};
    const led = {
      ledEnable: false, ledIntensity: 80, ledMode: 1, ...current, ...changes,
    };
    this.sendDesired({ led });
  }

  /** day: 'sunday'..'saturday' or 'all'. Disabled when time is null. */
  setSchedule(day, enabled, mode, time) {
    const entry = scheduleEntry(enabled, mode, time);
    const days = day === 'all' ? DAYS : [day];
    if (!days.every((d) => DAYS.includes(d))) throw new Error(`Unknown day ${day}`);
    const weeklySettings = { triggeredBy: 0 };
    for (const d of days) weeklySettings[d] = entry;
    this.sendDesired({ weeklySettings });
  }

  setDelay(enabled, mode, time) {
    this.sendDesired({ delay: scheduleEntry(enabled, mode, time) });
  }

  drive(direction) {
    const speed = direction === 'stop' ? 0 : 100;
    this.sendDynamic('joystick', { content: { speed, direction } });
  }

  exitManual() {
    this.sendDynamic('joystick', { content: { rcMode: 'exit' } });
  }

  requestTemperature() {
    if (!this.serial || !this.motorUnitSerial) throw new Error('Robot serial numbers are required');
    this.sendDynamic('temperature', { robotSerial: this.serial, msmu: this.motorUnitSerial });
  }
}

module.exports = {
  DolphinMqtt, signedIotUrl, parseTime, scheduleEntry, DAYS, NO_TIME,
};
