import axios from "axios";

const BASE = process.env.BASE_API_URL!;
const EMAIL = process.env.USER_EMAIL!;
const PASSWORD = process.env.USER_PASSWORD!;

let accessToken: string | null = null;
let refreshToken: string | null = null;
let tokenPromise: Promise<string> | null = null;

async function login(): Promise<{ accessToken: string; refreshToken: string }> {
  const { data } = await axios.post(`${BASE}/auth/signin`, {
    email: EMAIL,
    password: PASSWORD,
  });
  return { accessToken: data.accessToken, refreshToken: data.refreshToken };
}

async function checkSession(token: string): Promise<boolean> {
  try {
    await axios.post(`${BASE}/auth/session`, { token });
    return true;
  } catch (e: any) {
    if (e.response?.status === 401 || e.response?.status === 403) return false;
    throw e;
  }
}

export async function getValidAccessToken(): Promise<string> {
  if (tokenPromise) return tokenPromise;
  if (accessToken) {
    const valid = await checkSession(accessToken);
    if (valid) return accessToken;
  }
  tokenPromise = (async () => {
    try {
      const tokens = await login();
      accessToken = tokens.accessToken;
      refreshToken = tokens.refreshToken;
      return accessToken;
    } finally {
      tokenPromise = null;
    }
  })();
  return tokenPromise;
}

export async function refreshAccessToken(): Promise<string> {
  accessToken = null;
  return getValidAccessToken();
}
