import { errorResponse, getCookie, json, randomToken, sha256 } from "./http";

const STATE_COOKIE = "oauth_state";
const SESSION_DAYS = 30;
const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

export interface GoogleUser {
	sub: string;
	email: string;
	email_verified?: boolean;
	name?: string;
	picture?: string;
}

export interface Profile {
	id: string;
	email: string;
	display_name: string | null;
	avatar_url: string | null;
	created_at: string | null;
}

function callbackUrl(request: Request): string {
	return new URL("/auth/google/callback", request.url).toString();
}

export function startGoogleLogin(request: Request, env: Env): Response {
	if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
		return errorResponse("Google login is not configured: set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET", 500);
	}
	const state = randomToken(16);
	const url = new URL(GOOGLE_AUTH_URL);
	url.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
	url.searchParams.set("redirect_uri", callbackUrl(request));
	url.searchParams.set("response_type", "code");
	url.searchParams.set("scope", "openid email profile");
	url.searchParams.set("state", state);
	url.searchParams.set("prompt", "select_account");

	return new Response(null, {
		status: 302,
		headers: {
			Location: url.toString(),
			"Set-Cookie": `${STATE_COOKIE}=${state}; Path=/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
		},
	});
}

async function fetchGoogleUser(code: string, request: Request, env: Env): Promise<GoogleUser> {
	const tokenResponse = await fetch(GOOGLE_TOKEN_URL, {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({
			code,
			client_id: env.GOOGLE_CLIENT_ID,
			client_secret: env.GOOGLE_CLIENT_SECRET,
			redirect_uri: callbackUrl(request),
			grant_type: "authorization_code",
		}),
	});
	if (!tokenResponse.ok) throw new Error("Google token exchange failed");
	const { access_token } = await tokenResponse.json<{ access_token: string }>();

	const userResponse = await fetch(GOOGLE_USERINFO_URL, {
		headers: { Authorization: `Bearer ${access_token}` },
	});
	if (!userResponse.ok) throw new Error("Google userinfo request failed");
	return userResponse.json<GoogleUser>();
}

// 같은 Google 계정(google_sub)이면 항상 같은 프로필로 로그인한다.
export async function findOrCreateProfile(db: D1Database, user: GoogleUser): Promise<Profile> {
	const existing = await db
		.prepare("SELECT id, email, display_name, avatar_url, created_at FROM profiles WHERE google_sub = ?")
		.bind(user.sub)
		.first<Profile>();
	if (existing) return existing;

	const id = crypto.randomUUID();
	await db
		.prepare("INSERT INTO profiles (id, google_sub, email, display_name, avatar_url) VALUES (?, ?, ?, ?, ?)")
		.bind(id, user.sub, user.email, user.name ?? user.email, user.picture ?? null)
		.run();
	return (await db
		.prepare("SELECT id, email, display_name, avatar_url, created_at FROM profiles WHERE id = ?")
		.bind(id)
		.first<Profile>())!;
}

export async function createSession(db: D1Database, userId: string): Promise<string> {
	const token = randomToken();
	const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
	await db
		.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
		.bind(await sha256(token), userId, expiresAt)
		.run();
	return token;
}

export async function handleGoogleCallback(request: Request, env: Env): Promise<Response> {
	const url = new URL(request.url);
	const code = url.searchParams.get("code");
	const state = url.searchParams.get("state");
	const expectedState = getCookie(request, STATE_COOKIE);

	if (!code || !state || !expectedState || state !== expectedState) {
		return errorResponse("Invalid login state", 400);
	}

	let googleUser: GoogleUser;
	try {
		googleUser = await fetchGoogleUser(code, request, env);
	} catch {
		return errorResponse("Google login failed", 502);
	}
	if (!googleUser.sub || !googleUser.email || googleUser.email_verified === false) {
		return errorResponse("Google account is not verified", 403);
	}

	const profile = await findOrCreateProfile(env.DB, googleUser);
	const token = await createSession(env.DB, profile.id);

	// 토큰은 URL fragment로 넘겨 서버 로그에 남지 않게 한다.
	return new Response(null, {
		status: 302,
		headers: {
			Location: `${env.FRONTEND_ORIGIN}/auth/callback#token=${token}`,
			"Set-Cookie": `${STATE_COOKIE}=; Path=/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
		},
	});
}

function bearerToken(request: Request): string | null {
	const header = request.headers.get("Authorization");
	if (!header?.startsWith("Bearer ")) return null;
	return header.slice("Bearer ".length).trim() || null;
}

export async function getSessionUser(request: Request, env: Env): Promise<Profile | null> {
	const token = bearerToken(request);
	if (!token) return null;
	return env.DB.prepare(
		`SELECT p.id, p.email, p.display_name, p.avatar_url, p.created_at
		 FROM sessions s JOIN profiles p ON p.id = s.user_id
		 WHERE s.token_hash = ? AND s.expires_at > ?`,
	)
		.bind(await sha256(token), new Date().toISOString())
		.first<Profile>();
}

export async function handleMe(request: Request, env: Env): Promise<Response> {
	const user = await getSessionUser(request, env);
	if (!user) return errorResponse("Unauthorized", 401);
	return json({ user });
}

export async function handleLogout(request: Request, env: Env): Promise<Response> {
	const token = bearerToken(request);
	if (token) {
		await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(token)).run();
	}
	return new Response(null, { status: 204 });
}
