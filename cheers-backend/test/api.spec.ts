import { env, SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createSession, findOrCreateProfile } from "../src/auth";

const API = "https://api.example.com";

async function makeUser(name: string) {
	const sub = `${name}-${crypto.randomUUID()}`;
	const profile = await findOrCreateProfile(env.DB, { sub, email: `${sub}@example.com`, name });
	const token = await createSession(env.DB, profile.id);
	return { id: profile.id, headers: { Authorization: `Bearer ${token}` } };
}

function call(path: string, init: RequestInit & { as?: { headers: Record<string, string> } } = {}) {
	const { as, ...rest } = init;
	const headers = { ...(as?.headers ?? {}), ...((rest.headers as Record<string, string>) ?? {}) };
	if (rest.body && typeof rest.body === "string") headers["Content-Type"] = "application/json";
	return SELF.fetch(`${API}${path}`, { ...rest, headers });
}

async function createProject(as: { headers: Record<string, string> }) {
	const response = await call("/projects", {
		method: "POST",
		as,
		body: JSON.stringify({
			name: "Friday",
			expires_at: new Date(Date.now() + 86400000).toISOString(),
			prompts: ["p1", "p2"],
		}),
	});
	expect(response.status).toBe(201);
	return (await response.json()) as { id: string; prompts: string[] };
}

async function uploadPhoto(as: { headers: Record<string, string> }, projectId: string, slot: number) {
	return call(`/projects/${projectId}/slots/${slot}/photo`, {
		method: "PUT",
		as,
		headers: { "Content-Type": "image/jpeg" },
		body: new Uint8Array([1, 2, 3, 4]),
	});
}

async function completePint(as: { headers: Record<string, string> }, projectId: string, slot: number) {
	const { path } = (await (await uploadPhoto(as, projectId, slot)).json()) as { path: string };
	const response = await call(`/projects/${projectId}/slots`, {
		method: "POST",
		as,
		body: JSON.stringify({ slot_number: slot, answer: "cheers", path }),
	});
	expect(response.status).toBe(201);
	return (await response.json()) as { id: string };
}

describe("프로젝트", () => {
	it("로그인하지 않으면 만들 수 없다", async () => {
		const response = await call("/projects", { method: "POST", body: JSON.stringify({ name: "x" }) });
		expect(response.status).toBe(401);
	});

	it("만든 사람은 자동으로 참가자가 되고 내 목록에 보인다", async () => {
		const alice = await makeUser("alice");
		const project = await createProject(alice);
		expect(project.prompts).toEqual(["p1", "p2"]);

		const mine = (await (await call("/me/projects", { as: alice })).json()) as Array<{ id: string; participant_count: number }>;
		expect(mine.find((p) => p.id === project.id)?.participant_count).toBe(1);
	});

	it("만든 사람만 이름을 바꾸거나 삭제할 수 있다", async () => {
		const alice = await makeUser("alice");
		const bob = await makeUser("bob");
		const project = await createProject(alice);

		expect((await call(`/projects/${project.id}`, { method: "PATCH", as: bob, body: JSON.stringify({ name: "hack" }) })).status).toBe(403);
		expect((await call(`/projects/${project.id}`, { method: "DELETE", as: bob })).status).toBe(403);
		expect((await call(`/projects/${project.id}`, { method: "PATCH", as: alice, body: JSON.stringify({ name: "Renamed" }) })).status).toBe(200);
	});

	it("프로젝트를 삭제하면 사진도 함께 지운다", async () => {
		const alice = await makeUser("alice");
		const project = await createProject(alice);
		await completePint(alice, project.id, 1);
		const key = `${alice.id}/${project.id}/1.jpg`;
		expect(await env.PHOTOS.get(key)).not.toBeNull();

		expect((await call(`/projects/${project.id}`, { method: "DELETE", as: alice })).status).toBe(204);
		expect((await call(`/projects/${project.id}`)).status).toBe(404);
		await expect.poll(() => env.PHOTOS.get(key)).toBeNull();
	});
});

describe("참가자", () => {
	it("참여는 여러 번 해도 한 번만 등록된다", async () => {
		const alice = await makeUser("alice");
		const bob = await makeUser("bob");
		const project = await createProject(alice);

		await call(`/projects/${project.id}/join`, { method: "POST", as: bob });
		await call(`/projects/${project.id}/join`, { method: "POST", as: bob });
		const participants = (await (await call(`/projects/${project.id}/participants`)).json()) as Array<{ user_id: string }>;
		expect(participants.filter((p) => p.user_id === bob.id)).toHaveLength(1);
	});

	it("만든 사람만 참가자를 제거할 수 있다", async () => {
		const alice = await makeUser("alice");
		const bob = await makeUser("bob");
		const carol = await makeUser("carol");
		const project = await createProject(alice);
		await call(`/projects/${project.id}/join`, { method: "POST", as: bob });
		await call(`/projects/${project.id}/join`, { method: "POST", as: carol });

		expect((await call(`/projects/${project.id}/participants/${bob.id}`, { method: "DELETE", as: carol })).status).toBe(403);
		expect((await call(`/projects/${project.id}/participants/${bob.id}`, { method: "DELETE", as: alice })).status).toBe(204);
		const participants = (await (await call(`/projects/${project.id}/participants`)).json()) as Array<{ user_id: string }>;
		expect(participants.map((p) => p.user_id)).not.toContain(bob.id);
	});

	it("참가자를 제거하면 그 사람의 핀트와 사진도 함께 지운다", async () => {
		const alice = await makeUser("alice");
		const bob = await makeUser("bob");
		const project = await createProject(alice);
		await call(`/projects/${project.id}/join`, { method: "POST", as: bob });
		await completePint(alice, project.id, 1);
		await completePint(bob, project.id, 1);
		const bobKey = `${bob.id}/${project.id}/1.jpg`;

		await call(`/projects/${project.id}/participants/${bob.id}`, { method: "DELETE", as: alice });

		const slots = (await (await call(`/projects/${project.id}/slots`)).json()) as Array<{ user_id: string }>;
		expect(slots.map((s) => s.user_id)).toEqual([alice.id]);
		await expect.poll(() => env.PHOTOS.get(bobKey)).toBeNull();
	});

	it("참가자 목록에는 이메일이 포함되지 않는다", async () => {
		const alice = await makeUser("alice");
		const project = await createProject(alice);
		const body = await (await call(`/projects/${project.id}/participants`)).text();
		expect(body).not.toContain("@example.com");
	});
});

describe("사진과 핀트", () => {
	it("참가자가 아니면 사진을 올릴 수 없다", async () => {
		const alice = await makeUser("alice");
		const bob = await makeUser("bob");
		const project = await createProject(alice);
		expect((await uploadPhoto(bob, project.id, 1)).status).toBe(403);
	});

	it("이미지가 아닌 파일은 거부한다", async () => {
		const alice = await makeUser("alice");
		const project = await createProject(alice);
		const response = await call(`/projects/${project.id}/slots/1/photo`, {
			method: "PUT",
			as: alice,
			headers: { "Content-Type": "text/html" },
			body: "<script>",
		});
		expect(response.status).toBe(415);
	});

	it("업로드한 사진을 그대로 내려준다", async () => {
		const alice = await makeUser("alice");
		const project = await createProject(alice);
		const { photo_url } = (await (await uploadPhoto(alice, project.id, 1)).json()) as { photo_url: string };

		const photo = await SELF.fetch(photo_url);
		expect(photo.headers.get("Content-Type")).toBe("image/jpeg");
		expect([...new Uint8Array(await photo.arrayBuffer())]).toEqual([1, 2, 3, 4]);
	});

	it("다른 사람의 사진 경로로는 핀트를 등록할 수 없다", async () => {
		const alice = await makeUser("alice");
		const bob = await makeUser("bob");
		const project = await createProject(alice);
		await call(`/projects/${project.id}/join`, { method: "POST", as: bob });

		const response = await call(`/projects/${project.id}/slots`, {
			method: "POST",
			as: bob,
			body: JSON.stringify({ slot_number: 1, answer: "x", path: `/photos/${alice.id}/${project.id}/1.jpg` }),
		});
		expect(response.status).toBe(400);
	});

	it("핀트를 등록하면 진행도가 오르고 다른 참가자에게 알림이 가며, 같은 칸은 다시 등록할 수 없다", async () => {
		const alice = await makeUser("alice");
		const bob = await makeUser("bob");
		const project = await createProject(alice);
		await call(`/projects/${project.id}/join`, { method: "POST", as: bob });

		await completePint(bob, project.id, 1);

		const participants = (await (await call(`/projects/${project.id}/participants`)).json()) as Array<{ user_id: string; progress: number }>;
		expect(participants.find((p) => p.user_id === bob.id)?.progress).toBe(1);

		const aliceNotes = (await (await call("/notifications", { as: alice })).json()) as Array<{ type: string }>;
		expect(aliceNotes.map((n) => n.type)).toContain("new_post");
		const bobNotes = (await (await call("/notifications", { as: bob })).json()) as unknown[];
		expect(bobNotes).toHaveLength(0);

		const { path } = (await (await uploadPhoto(bob, project.id, 1)).json()) as { path: string };
		const again = await call(`/projects/${project.id}/slots`, {
			method: "POST",
			as: bob,
			body: JSON.stringify({ slot_number: 1, answer: "again", path }),
		});
		expect(again.status).toBe(409);
	});

	it("로그인하지 않아도 결과용 핀트 목록을 볼 수 있다", async () => {
		const alice = await makeUser("alice");
		const project = await createProject(alice);
		await completePint(alice, project.id, 1);

		const slots = (await (await call(`/projects/${project.id}/slots`)).json()) as Array<{ photo_url: string; cheers_count: number }>;
		expect(slots).toHaveLength(1);
		expect(slots[0].photo_url).toBe(`${API}/photos/${alice.id}/${project.id}/1.jpg`);
		expect(slots[0].cheers_count).toBe(0);
	});
});

describe("응원과 댓글", () => {
	it("응원은 한 번만 집계되고 알림도 한 번만 간다", async () => {
		const alice = await makeUser("alice");
		const bob = await makeUser("bob");
		const project = await createProject(alice);
		const slot = await completePint(alice, project.id, 1);

		await call(`/slots/${slot.id}/cheers`, { method: "POST", as: bob });
		await call(`/slots/${slot.id}/cheers`, { method: "POST", as: bob });

		const interactions = (await (await call(`/slots/${slot.id}/interactions`, { as: bob })).json()) as {
			cheers_count: number;
			has_cheered: boolean;
		};
		expect(interactions).toMatchObject({ cheers_count: 1, has_cheered: true });
		const notes = (await (await call("/notifications", { as: alice })).json()) as Array<{ type: string }>;
		expect(notes.filter((n) => n.type === "like")).toHaveLength(1);

		await call(`/slots/${slot.id}/cheers`, { method: "DELETE", as: bob });
		const after = (await (await call(`/slots/${slot.id}/interactions`, { as: bob })).json()) as { cheers_count: number };
		expect(after.cheers_count).toBe(0);
	});

	it("자기 핀트에 응원하면 알림을 만들지 않는다", async () => {
		const alice = await makeUser("alice");
		const project = await createProject(alice);
		const slot = await completePint(alice, project.id, 1);
		await call(`/slots/${slot.id}/cheers`, { method: "POST", as: alice });
		const notes = (await (await call("/notifications", { as: alice })).json()) as unknown[];
		expect(notes).toHaveLength(0);
	});

	it("댓글은 작성자만 수정·삭제할 수 있다", async () => {
		const alice = await makeUser("alice");
		const bob = await makeUser("bob");
		const project = await createProject(alice);
		const slot = await completePint(alice, project.id, 1);

		const created = await call(`/slots/${slot.id}/comments`, { method: "POST", as: bob, body: JSON.stringify({ content: "nice" }) });
		expect(created.status).toBe(201);
		const comment = (await created.json()) as { id: string; profiles: { display_name: string } };
		expect(comment.profiles.display_name).toBe("bob");

		expect((await call(`/comments/${comment.id}`, { method: "PATCH", as: alice, body: JSON.stringify({ content: "x" }) })).status).toBe(403);
		expect((await call(`/comments/${comment.id}`, { method: "DELETE", as: alice })).status).toBe(403);
		expect((await call(`/comments/${comment.id}`, { method: "PATCH", as: bob, body: JSON.stringify({ content: "edited" }) })).status).toBe(200);
		expect((await call(`/comments/${comment.id}`, { method: "DELETE", as: bob })).status).toBe(204);
	});
});

describe("알림", () => {
	it("내 알림만 보이고 읽음 처리할 수 있다", async () => {
		const alice = await makeUser("alice");
		const bob = await makeUser("bob");
		const project = await createProject(alice);
		const slot = await completePint(alice, project.id, 1);
		await call(`/slots/${slot.id}/comments`, { method: "POST", as: bob, body: JSON.stringify({ content: "hi" }) });

		const notes = (await (await call("/notifications", { as: alice })).json()) as Array<{
			read: boolean;
			sender: { display_name: string };
			pint_slots: { slot_number: number };
		}>;
		expect(notes).toHaveLength(1);
		expect(notes[0]).toMatchObject({ read: false, sender: { display_name: "bob" }, pint_slots: { slot_number: 1 } });

		expect((await call("/notifications", { as: bob })).status).toBe(200);
		expect((await call("/notifications")).status).toBe(401);

		await call("/notifications/read", { method: "POST", as: alice });
		const after = (await (await call("/notifications", { as: alice })).json()) as Array<{ read: boolean }>;
		expect(after.every((n) => n.read)).toBe(true);
	});
});
