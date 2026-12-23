'use strict';

/**
 * MyDolphin Plus cloud API.
 *
 * Login uses the same flow as the MyDolphin Plus app: AWS Cognito CUSTOM_AUTH
 * with a one-time code that Maytronics sends by email. The refresh token from
 * that login is kept and used to get new id tokens, so the code is only needed
 * again when Maytronics ends the session.
 *
 * Endpoints and constants follow the Home Assistant integration
 * github.com/sh00t2kill/dolphin-robot (v1.0.27).
 */

const COGNITO_CLIENT_ID = '4ed12eq01o6n0tl5f0sqmkq2na';
const COGNITO_ENDPOINT = 'https://cognito-idp.us-west-2.amazonaws.com/';

const APPS_BASE = 'https://apps.maytronics.com';
const AUTHENTICATE_USER_URL = `${APPS_BASE}/mobapi/user/authenticate-user/`;
const AWS_TOKEN_URL = `${APPS_BASE}/mt-sso/aws/getToken/`;
const ROBOT_DETAILS_URL = `${APPS_BASE}/mobapi/serial-numbers/getRobotDetailsByRobotSN/`;
const ROBOT_FEATURES_URL = `${APPS_BASE}/mobapi/serial-numbers/getSernFeatures/`;
// The features API needs a device type; 62 is what the app sends
const ROBOT_FEATURES_DEVICE_TYPE = '62';

// Clean modes by the id the features API gives them; null = hidden in the app
const CLEAN_MODE_FEATURES = {
  291: 'all', 22: 'short', 23: 'floor', 211: 'stairs', 292: null,
};

const APP_KEY = '346BDE92-53D1-4829-8A2E-B496014B586C';
const APP_VERSION = 'ios_3.1.7_2';
const USER_AGENT = 'Homey-DolphinRobot/0.4.0';

const REQUEST_TIMEOUT_MS = 20000;
const ID_TOKEN_REFRESH_WINDOW_S = 300;

/** Cognito rejected the refresh token: a new login with an email code is needed. */
class ReauthRequiredError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ReauthRequiredError';
  }
}

/** The code the user typed is wrong; the login session stays valid for a retry. */
class WrongCodeError extends Error {
  constructor(message, session) {
    super(message);
    this.name = 'WrongCodeError';
    this.session = session;
  }
}

async function request(url, options = {}) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch (err) {
    body = text;
  }
  return { status: res.status, body, text };
}

async function cognitoCall(target, payload) {
  const { status, body, text } = await request(COGNITO_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-amz-json-1.1',
      'X-Amz-Target': `AWSCognitoIdentityProviderService.${target}`,
      'User-Agent': USER_AGENT,
    },
    body: JSON.stringify(payload),
  });

  if (status >= 400) {
    const type = (body && body.__type) || '';
    const message = (body && body.message) || text;
    const err = new Error(`Cognito ${target} failed (${status}): ${type} ${message}`.trim());
    err.cognitoType = type;
    err.status = status;
    throw err;
  }
  return body;
}

/** Step 1 of the login: Maytronics emails a code. Returns the Cognito session. */
async function startEmailLogin(email) {
  const res = await cognitoCall('InitiateAuth', {
    AuthFlow: 'CUSTOM_AUTH',
    ClientId: COGNITO_CLIENT_ID,
    AuthParameters: { USERNAME: email },
    ClientMetadata: {},
  });
  if (res.ChallengeName !== 'CUSTOM_CHALLENGE' || !res.Session) {
    throw new Error(`Unexpected Cognito challenge: ${res.ChallengeName}`);
  }
  return res.Session;
}

/**
 * Step 2 of the login: send the code from the email.
 * Returns { idToken, refreshToken, idTokenExpiresAt }.
 */
async function finishEmailLogin(email, session, code) {
  let res;
  try {
    res = await cognitoCall('RespondToAuthChallenge', {
      ChallengeName: 'CUSTOM_CHALLENGE',
      ClientId: COGNITO_CLIENT_ID,
      Session: session,
      ChallengeResponses: { USERNAME: email, ANSWER: String(code).trim() },
      ClientMetadata: {},
    });
  } catch (err) {
    if (err.cognitoType && err.cognitoType.includes('NotAuthorizedException')) {
      throw new Error('The code is invalid or expired, or too many attempts were made. Request a new code.');
    }
    throw err;
  }

  const auth = res.AuthenticationResult;
  if (!auth || !auth.IdToken) {
    // Cognito answers a wrong code with a new challenge and a new session.
    throw new WrongCodeError('Wrong code, please try again.', res.Session || session);
  }
  return {
    idToken: auth.IdToken,
    refreshToken: auth.RefreshToken,
    idTokenExpiresAt: Date.now() / 1000 + Number(auth.ExpiresIn || 3600),
  };
}

function bearerHeaders(idToken, extra = {}) {
  return {
    AppKey: APP_KEY,
    app_version: APP_VERSION,
    Accept: '*/*',
    'User-Agent': USER_AGENT,
    Authorization: `Bearer ${idToken}`,
    ...extra,
  };
}

async function bearerRequest(method, url, idToken, form) {
  const options = { method, headers: bearerHeaders(idToken) };
  if (method === 'POST') {
    options.headers['Content-Type'] = 'application/x-www-form-urlencoded';
    options.body = form || '';
  }
  const { status, body, text } = await request(url, options);
  if (status >= 400) {
    const err = new Error(`${url} returned HTTP ${status}: ${text.slice(0, 200)}`);
    err.status = status;
    throw err;
  }
  if (!body || typeof body !== 'object') {
    throw new Error(`${url} returned an unexpected answer`);
  }
  return body;
}

/** The user's profile: Sernum (power supply) and eSERNUM (motor unit / robot). */
async function fetchProfile(idToken) {
  const body = await bearerRequest('POST', AUTHENTICATE_USER_URL, idToken, '');
  const data = body.Data;
  if (!data || typeof data !== 'object' || !data.eSERNUM) {
    throw new Error(`No robot found on this account (${body.Alert || 'empty profile'})`);
  }
  return data;
}

/** Product name and family; optional. */
async function fetchRobotDetails(idToken, serial) {
  try {
    const body = await bearerRequest(
      'POST', ROBOT_DETAILS_URL, idToken, `SERNUM=${encodeURIComponent(serial)}`,
    );
    return body.Status === '1' && body.Data && typeof body.Data === 'object' ? body.Data : {};
  } catch (err) {
    return {};
  }
}

/**
 * Clean modes this robot supports according to the features API, or null when
 * the API lists none or an unknown one (then every mode is offered).
 */
async function fetchCleanModes(idToken, serial) {
  try {
    const url = `${ROBOT_FEATURES_URL}?Sernum=${encodeURIComponent(serial)}&device_type=${ROBOT_FEATURES_DEVICE_TYPE}`;
    const body = await bearerRequest('GET', url, idToken);
    const features = body.Status === '1' && body.Data && Array.isArray(body.Data.features) ? body.Data.features : null;
    if (!features) return null;
    const modesFeature = features.find((f) => f && String(f.id) === '2');
    const subs = modesFeature && Array.isArray(modesFeature.subFeatures) ? modesFeature.subFeatures : null;
    if (!subs) return null;
    const ids = subs.map((sub) => String(sub && sub.id));
    if (ids.some((id) => !(id in CLEAN_MODE_FEATURES))) return null;
    const modes = ids.map((id) => CLEAN_MODE_FEATURES[id]).filter(Boolean);
    return modes.length ? modes : null;
  } catch (err) {
    return null;
  }
}

/** Temporary AWS credentials for AWS IoT: { AccessKeyId, SecretAccessKey, Token }. */
async function fetchAwsCredentials(idToken) {
  const body = await bearerRequest('GET', AWS_TOKEN_URL, idToken);
  const data = body.Data;
  if (!data || !data.AccessKeyId) {
    throw new Error(`getToken returned no credentials (${body.Alert || 'empty'})`);
  }
  return data;
}

/**
 * Keeps the Cognito tokens of one device fresh.
 * `tokens` is { idToken, refreshToken, idTokenExpiresAt }; onTokens(tokens)
 * is called after a refresh so the device can store them.
 */
class MaytronicsSession {
  constructor(tokens, onTokens) {
    this.tokens = { ...tokens };
    this.onTokens = onTokens;
  }

  async getIdToken(force = false) {
    const now = Date.now() / 1000;
    const { idToken, idTokenExpiresAt, refreshToken } = this.tokens;
    if (!force && idToken && (idTokenExpiresAt || 0) - now > ID_TOKEN_REFRESH_WINDOW_S) {
      return idToken;
    }
    if (!refreshToken) throw new ReauthRequiredError('No refresh token stored');

    let res;
    try {
      res = await cognitoCall('InitiateAuth', {
        AuthFlow: 'REFRESH_TOKEN_AUTH',
        ClientId: COGNITO_CLIENT_ID,
        AuthParameters: { REFRESH_TOKEN: refreshToken },
        ClientMetadata: {},
      });
    } catch (err) {
      // Only a rejected token needs a new email code; network errors are retried.
      if (err.cognitoType && err.cognitoType.includes('NotAuthorizedException')) {
        throw new ReauthRequiredError('Maytronics ended the login session');
      }
      throw err;
    }

    const auth = res.AuthenticationResult;
    if (!auth || !auth.IdToken) throw new Error('Refresh returned no id token');

    this.tokens = {
      idToken: auth.IdToken,
      refreshToken: auth.RefreshToken || refreshToken,
      idTokenExpiresAt: Date.now() / 1000 + Number(auth.ExpiresIn || 3600),
    };
    if (this.onTokens) await this.onTokens(this.tokens);
    return this.tokens.idToken;
  }

  /** Run fn(idToken); on HTTP 401 refresh the id token once and retry. */
  async withIdToken(fn) {
    try {
      return await fn(await this.getIdToken());
    } catch (err) {
      if (err.status === 401) return fn(await this.getIdToken(true));
      throw err;
    }
  }

  fetchProfile() {
    return this.withIdToken(fetchProfile);
  }

  fetchRobotDetails(serial) {
    return this.withIdToken((t) => fetchRobotDetails(t, serial));
  }

  fetchAwsCredentials() {
    return this.withIdToken(fetchAwsCredentials);
  }

  fetchCleanModes(serial) {
    return this.withIdToken((t) => fetchCleanModes(t, serial));
  }
}

module.exports = {
  startEmailLogin,
  finishEmailLogin,
  fetchProfile,
  fetchRobotDetails,
  fetchCleanModes,
  MaytronicsSession,
  ReauthRequiredError,
  WrongCodeError,
};
