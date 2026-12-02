import { env, SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createSession, findOrCreateProfile } from "../src/auth";

describe("Google 로그인 시작", () => {
	it("state 쿠키와 함께 Google 로그인 페이지로 이동한다", async () => {
		const response = await SELF.fetch("https://api.example.com/auth/google/start", { redirect: "manual" });

		expect(response.status).toBe(302);
		const location = new URL(response.headers.get("Location")!);
		expect(location.origin + location.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
		expect(location.searchParams.get("redirect_uri")).toBe("https://api.example.com/auth/google/callback");
		const state = location.searchParams.get("state");
		expect(response.headers.get("Set-Cookie")).toContain(`oauth_state=${state};`);
	});

	it("Google 클라이언트 설정이 없으면 Google로 보내지 않고 오류를 알려준다", async () => {
		const { startGoogleLogin } = await import("../src/auth");
		const response = startGoogleLogin(new Request("https://api.example.com/auth/google/start"), {
			...env,
			GOOGLE_CLIENT_ID: "",
		});
		expect(response.status).toBe(500);
		expect(response.headers.get("Location")).toBeNull();
	});

	it("state가 일치하지 않으면 콜백을 거부한다", async () => {
		const response = await SELF.fetch("https://api.example.com/auth/google/callback?code=abc&state=wrong", {
			headers: { Cookie: "oauth_state=expected" },
			redirect: "manual",
		});
		expect(response.status).toBe(400);
	});
});

describe("기존 사용자 연결", () => {
	it("이미 가입한 사용자는 google_sub로 찾아 같은 프로필을 사용한다", async () => {
		const existingId = "11111111-1111-1111-1111-111111111111";
		await env.DB.prepare("INSERT INTO profiles (id, google_sub, email, display_name) VALUES (?, ?, ?, ?)")
			.bind(existingId, "google-sub-existing", "existing@example.com", "Existing")
			.run();

		const profile = await findOrCreateProfile(env.DB, { sub: "google-sub-existing", email: "existing@example.com" });
		expect(profile.id).toBe(existingId);
	});

	it("처음 로그인한 사용자는 새 프로필을 만든다", async () => {
		const profile = await findOrCreateProfile(env.DB, {
			sub: "google-sub-new",
			email: "new@example.com",
			name: "New User",
		});
		expect(profile.display_name).toBe("New User");

		const again = await findOrCreateProfile(env.DB, { sub: "google-sub-new", email: "new@example.com" });
		expect(again.id).toBe(profile.id);
	});
});

describe("세션", () => {
	it("유효한 토큰으로 내 정보를 조회하고, 로그아웃 후에는 거부한다", async () => {
		const profile = await findOrCreateProfile(env.DB, { sub: "google-sub-session", email: "s@example.com" });
		const token = await createSession(env.DB, profile.id);
		const auth = { Authorization: `Bearer ${token}` };

		const me = await SELF.fetch("https://api.example.com/auth/me", { headers: auth });
		expect(me.status).toBe(200);
		expect(((await me.json()) as { user: { id: string } }).user.id).toBe(profile.id);

		const logout = await SELF.fetch("https://api.example.com/auth/logout", { method: "POST", headers: auth });
		expect(logout.status).toBe(204);

		const afterLogout = await SELF.fetch("https://api.example.com/auth/me", { headers: auth });
		expect(afterLogout.status).toBe(401);
	});

	it("만료된 세션은 거부한다", async () => {
		const profile = await findOrCreateProfile(env.DB, { sub: "google-sub-expired", email: "e@example.com" });
		const token = await createSession(env.DB, profile.id);
		await env.DB.prepare("UPDATE sessions SET expires_at = ? WHERE user_id = ?")
			.bind(new Date(Date.now() - 1000).toISOString(), profile.id)
			.run();

		const me = await SELF.fetch("https://api.example.com/auth/me", { headers: { Authorization: `Bearer ${token}` } });
		expect(me.status).toBe(401);
	});
});
