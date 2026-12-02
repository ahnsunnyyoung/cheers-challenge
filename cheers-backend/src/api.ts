import { getSessionUser, type Profile } from "./auth";
import { errorResponse, json } from "./http";

const MAX_PHOTO_BYTES = 20 * 1024 * 1024;
const PHOTO_TYPES: Record<string, string> = {
	"image/jpeg": "jpg",
	"image/png": "png",
	"image/webp": "webp",
	"image/gif": "gif",
	"image/heic": "heic",
	"image/heif": "heif",
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class HttpError extends Error {
	constructor(
		public status: number,
		message: string,
	) {
		super(message);
	}
}

interface Ctx {
	request: Request;
	env: Env;
	params: Record<string, string>;
	user: Profile | null;
	waitUntil: (promise: Promise<unknown>) => void;
}

function requireUser(ctx: Ctx): Profile {
	if (!ctx.user) throw new HttpError(401, "Unauthorized");
	return ctx.user;
}

function requireUuid(value: string | undefined): string {
	if (!value || !UUID_RE.test(value)) throw new HttpError(404, "Not found");
	return value;
}

async function readJson<T>(request: Request): Promise<T> {
	try {
		return (await request.json()) as T;
	} catch {
		throw new HttpError(400, "Invalid JSON body");
	}
}

function requireText(value: unknown, field: string, maxLength: number): string {
	if (typeof value !== "string" || !value.trim()) throw new HttpError(400, `${field} is required`);
	const text = value.trim();
	if (text.length > maxLength) throw new HttpError(400, `${field} is too long`);
	return text;
}

function requireSlotNumber(value: unknown): number {
	const number = typeof value === "string" ? Number(value) : value;
	if (typeof number !== "number" || !Number.isInteger(number) || number < 1 || number > 12) {
		throw new HttpError(400, "slot_number must be between 1 and 12");
	}
	return number;
}

// 사진은 "/photos/<key>"로 저장하고, 응답할 때 현재 API 주소를 붙인다.
function photoUrl(request: Request, stored: string | null): string | null {
	if (!stored?.startsWith("/photos/")) return stored;
	return new URL(stored, request.url).toString();
}

function photoKeyFromPath(stored: string | null): string | null {
	return stored?.startsWith("/photos/") ? decodeURIComponent(stored.slice("/photos/".length)) : null;
}

async function getProjectRow(db: D1Database, projectId: string) {
	const project = await db
		.prepare("SELECT id, name, creator_id, created_at, expires_at, status, prompts FROM projects WHERE id = ?")
		.bind(projectId)
		.first<{ id: string; name: string; creator_id: string; created_at: string; expires_at: string; status: string | null; prompts: string | null }>();
	if (!project) throw new HttpError(404, "Project not found");
	return { ...project, prompts: JSON.parse(project.prompts ?? "[]") as string[] };
}

async function requireParticipant(db: D1Database, projectId: string, userId: string): Promise<void> {
	const row = await db
		.prepare("SELECT 1 FROM participants WHERE project_id = ? AND user_id = ?")
		.bind(projectId, userId)
		.first();
	if (!row) throw new HttpError(403, "You are not a participant of this project");
}

async function getSlotOwner(db: D1Database, slotId: string) {
	const slot = await db
		.prepare("SELECT id, user_id, project_id FROM pint_slots WHERE id = ?")
		.bind(slotId)
		.first<{ id: string; user_id: string; project_id: string }>();
	if (!slot) throw new HttpError(404, "Pint not found");
	return slot;
}

function notificationStatement(
	db: D1Database,
	recipientId: string,
	senderId: string,
	type: "like" | "comment" | "new_post",
	projectId: string,
	slotId: string,
): D1PreparedStatement {
	return db
		.prepare("INSERT INTO notifications (id, recipient_id, sender_id, type, project_id, slot_id) VALUES (?, ?, ?, ?, ?, ?)")
		.bind(crypto.randomUUID(), recipientId, senderId, type, projectId, slotId);
}

// ---- 프로젝트 ----

async function listMyProjects(ctx: Ctx): Promise<Response> {
	const user = requireUser(ctx);
	const { results } = await ctx.env.DB.prepare(
		`SELECT p.id, p.name, p.created_at, p.expires_at,
		        (SELECT count(*) FROM participants c WHERE c.project_id = p.id) AS participant_count
		 FROM participants me JOIN projects p ON p.id = me.project_id
		 WHERE me.user_id = ?
		 ORDER BY p.created_at DESC`,
	)
		.bind(user.id)
		.all();
	return json(results);
}

async function getProject(ctx: Ctx): Promise<Response> {
	return json(await getProjectRow(ctx.env.DB, requireUuid(ctx.params.projectId)));
}

async function createProject(ctx: Ctx): Promise<Response> {
	const user = requireUser(ctx);
	const body = await readJson<{ name?: unknown; expires_at?: unknown; prompts?: unknown }>(ctx.request);
	const name = requireText(body.name, "name", 100);
	const expiresAt = typeof body.expires_at === "string" ? new Date(body.expires_at) : null;
	if (!expiresAt || Number.isNaN(expiresAt.getTime())) throw new HttpError(400, "expires_at is invalid");
	const prompts = body.prompts ?? [];
	if (!Array.isArray(prompts) || prompts.length > 12 || prompts.some((p) => typeof p !== "string" || p.length > 500)) {
		throw new HttpError(400, "prompts is invalid");
	}

	const id = crypto.randomUUID();
	await ctx.env.DB.batch([
		ctx.env.DB.prepare("INSERT INTO projects (id, name, creator_id, expires_at, prompts) VALUES (?, ?, ?, ?, ?)").bind(
			id,
			name,
			user.id,
			expiresAt.toISOString(),
			JSON.stringify(prompts),
		),
		ctx.env.DB.prepare("INSERT INTO participants (id, project_id, user_id, progress) VALUES (?, ?, ?, 0)").bind(
			crypto.randomUUID(),
			id,
			user.id,
		),
	]);
	return json(await getProjectRow(ctx.env.DB, id), 201);
}

async function updateProject(ctx: Ctx): Promise<Response> {
	const user = requireUser(ctx);
	const project = await getProjectRow(ctx.env.DB, requireUuid(ctx.params.projectId));
	if (project.creator_id !== user.id) throw new HttpError(403, "Only the creator can edit this project");
	const body = await readJson<{ name?: unknown }>(ctx.request);
	const name = requireText(body.name, "name", 100);
	await ctx.env.DB.prepare("UPDATE projects SET name = ? WHERE id = ?").bind(name, project.id).run();
	return json({ ...project, name });
}

async function deleteProject(ctx: Ctx): Promise<Response> {
	const user = requireUser(ctx);
	const project = await getProjectRow(ctx.env.DB, requireUuid(ctx.params.projectId));
	if (project.creator_id !== user.id) throw new HttpError(403, "Only the creator can delete this project");

	const { results } = await ctx.env.DB.prepare("SELECT photo_url FROM pint_slots WHERE project_id = ?")
		.bind(project.id)
		.all<{ photo_url: string | null }>();
	await ctx.env.DB.prepare("DELETE FROM projects WHERE id = ?").bind(project.id).run();

	const keys = results.map((r) => photoKeyFromPath(r.photo_url)).filter((k): k is string => !!k);
	ctx.waitUntil(Promise.all(keys.map((key) => ctx.env.PHOTOS.delete(key))));
	return new Response(null, { status: 204 });
}

// ---- 참가자 ----

async function listParticipants(ctx: Ctx): Promise<Response> {
	const projectId = requireUuid(ctx.params.projectId);
	const { results } = await ctx.env.DB.prepare(
		`SELECT pa.user_id, pa.progress, pa.joined_at, pr.display_name, pr.avatar_url
		 FROM participants pa JOIN profiles pr ON pr.id = pa.user_id
		 WHERE pa.project_id = ?
		 ORDER BY pa.progress DESC, pa.joined_at ASC`,
	)
		.bind(projectId)
		.all<{ user_id: string; progress: number; joined_at: string; display_name: string | null; avatar_url: string | null }>();
	return json(
		results.map(({ display_name, avatar_url, ...rest }) => ({ ...rest, profiles: { display_name, avatar_url } })),
	);
}

async function joinProject(ctx: Ctx): Promise<Response> {
	const user = requireUser(ctx);
	const project = await getProjectRow(ctx.env.DB, requireUuid(ctx.params.projectId));
	await ctx.env.DB.prepare(
		"INSERT OR IGNORE INTO participants (id, project_id, user_id, progress) VALUES (?, ?, ?, 0)",
	)
		.bind(crypto.randomUUID(), project.id, user.id)
		.run();
	return json({ project_id: project.id, user_id: user.id });
}

async function removeParticipant(ctx: Ctx): Promise<Response> {
	const user = requireUser(ctx);
	const project = await getProjectRow(ctx.env.DB, requireUuid(ctx.params.projectId));
	if (project.creator_id !== user.id) throw new HttpError(403, "Only the creator can remove participants");
	const targetId = requireUuid(ctx.params.userId);
	if (targetId === project.creator_id) throw new HttpError(400, "The creator cannot be removed");

	// 확인창 안내대로 진행도와 제출물(핀트·사진)도 함께 지운다.
	const { results } = await ctx.env.DB.prepare("SELECT photo_url FROM pint_slots WHERE project_id = ? AND user_id = ?")
		.bind(project.id, targetId)
		.all<{ photo_url: string | null }>();
	await ctx.env.DB.batch([
		ctx.env.DB.prepare("DELETE FROM pint_slots WHERE project_id = ? AND user_id = ?").bind(project.id, targetId),
		ctx.env.DB.prepare("DELETE FROM participants WHERE project_id = ? AND user_id = ?").bind(project.id, targetId),
	]);
	const keys = results.map((r) => photoKeyFromPath(r.photo_url)).filter((k): k is string => !!k);
	ctx.waitUntil(Promise.all(keys.map((key) => ctx.env.PHOTOS.delete(key))));
	return new Response(null, { status: 204 });
}

// ---- 사진 ----

async function uploadPhoto(ctx: Ctx): Promise<Response> {
	const user = requireUser(ctx);
	const projectId = requireUuid(ctx.params.projectId);
	const slotNumber = requireSlotNumber(ctx.params.slotNumber);
	await requireParticipant(ctx.env.DB, projectId, user.id);

	const contentType = (ctx.request.headers.get("Content-Type") ?? "").split(";")[0].trim().toLowerCase();
	const ext = PHOTO_TYPES[contentType];
	if (!ext) throw new HttpError(415, "Unsupported image type");
	const size = Number(ctx.request.headers.get("Content-Length"));
	if (!Number.isFinite(size) || size <= 0) throw new HttpError(411, "Content-Length is required");
	if (size > MAX_PHOTO_BYTES) throw new HttpError(413, "Photo must be 20MB or smaller");
	if (!ctx.request.body) throw new HttpError(400, "Photo is required");

	const key = `${user.id}/${projectId}/${slotNumber}.${ext}`;
	await ctx.env.PHOTOS.put(key, ctx.request.body, { metadata: { contentType } });
	const stored = `/photos/${key}`;
	return json({ photo_url: photoUrl(ctx.request, stored), path: stored }, 201);
}

async function servePhoto(ctx: Ctx): Promise<Response> {
	const key = decodeURIComponent(ctx.params.key);
	const { value, metadata } = await ctx.env.PHOTOS.getWithMetadata<{ contentType?: string }>(key, {
		type: "stream",
		cacheTtl: 3600,
	});
	if (!value) return errorResponse("Photo not found", 404);
	return new Response(value, {
		headers: {
			"Content-Type": metadata?.contentType ?? "application/octet-stream",
			"Cache-Control": "public, max-age=86400",
		},
	});
}

// ---- 핀트(슬롯) ----

async function listSlots(ctx: Ctx): Promise<Response> {
	const projectId = requireUuid(ctx.params.projectId);
	const slotParam = new URL(ctx.request.url).searchParams.get("slot_number");
	const slotNumber = slotParam === null ? null : requireSlotNumber(slotParam);

	const { results } = await ctx.env.DB.prepare(
		`SELECT s.id, s.project_id, s.user_id, s.slot_number, s.photo_url, s.answer, s.submitted_at,
		        pr.display_name, pr.avatar_url,
		        (SELECT count(*) FROM pint_cheers c WHERE c.pint_slot_id = s.id) AS cheers_count,
		        (SELECT count(*) FROM pint_comments m WHERE m.pint_slot_id = s.id) AS comments_count
		 FROM pint_slots s JOIN profiles pr ON pr.id = s.user_id
		 WHERE s.project_id = ?1 AND (?2 IS NULL OR s.slot_number = ?2)
		 ORDER BY s.slot_number ASC, s.submitted_at DESC`,
	)
		.bind(projectId, slotNumber)
		.all<Record<string, unknown> & { photo_url: string | null; display_name: string | null; avatar_url: string | null }>();

	return json(
		results.map(({ display_name, avatar_url, photo_url, ...rest }) => ({
			...rest,
			photo_url: photoUrl(ctx.request, photo_url),
			profiles: { display_name, avatar_url },
		})),
	);
}

async function createSlot(ctx: Ctx): Promise<Response> {
	const user = requireUser(ctx);
	const projectId = requireUuid(ctx.params.projectId);
	await requireParticipant(ctx.env.DB, projectId, user.id);
	const body = await readJson<{ slot_number?: unknown; answer?: unknown; path?: unknown }>(ctx.request);
	const slotNumber = requireSlotNumber(body.slot_number);
	const answer = requireText(body.answer, "answer", 1000);

	const expectedPrefix = `/photos/${user.id}/${projectId}/${slotNumber}.`;
	if (typeof body.path !== "string" || !body.path.startsWith(expectedPrefix)) {
		throw new HttpError(400, "Upload the photo for this pint first");
	}

	const existing = await ctx.env.DB.prepare(
		"SELECT 1 FROM pint_slots WHERE project_id = ? AND user_id = ? AND slot_number = ?",
	)
		.bind(projectId, user.id, slotNumber)
		.first();
	if (existing) throw new HttpError(409, "You already completed this pint");

	const slotId = crypto.randomUUID();
	const { results: others } = await ctx.env.DB.prepare(
		"SELECT user_id FROM participants WHERE project_id = ? AND user_id != ?",
	)
		.bind(projectId, user.id)
		.all<{ user_id: string }>();

	await ctx.env.DB.batch([
		ctx.env.DB.prepare(
			"INSERT INTO pint_slots (id, project_id, user_id, slot_number, photo_url, answer) VALUES (?, ?, ?, ?, ?, ?)",
		).bind(slotId, projectId, user.id, slotNumber, body.path, answer),
		ctx.env.DB.prepare(
			"UPDATE participants SET progress = ? WHERE project_id = ? AND user_id = ? AND progress < ?",
		).bind(slotNumber, projectId, user.id, slotNumber),
		...others.map((o) => notificationStatement(ctx.env.DB, o.user_id, user.id, "new_post", projectId, slotId)),
	]);

	return json({ id: slotId, project_id: projectId, user_id: user.id, slot_number: slotNumber }, 201);
}

// ---- 응원 / 댓글 ----

const COMMENT_SELECT = `SELECT m.id, m.user_id, m.content, m.created_at, m.updated_at, pr.display_name, pr.avatar_url
	FROM pint_comments m JOIN profiles pr ON pr.id = m.user_id`;

function shapeComment(row: Record<string, unknown> & { display_name: unknown; avatar_url: unknown }) {
	const { display_name, avatar_url, ...rest } = row;
	return { ...rest, profiles: { display_name, avatar_url } };
}

async function getInteractions(ctx: Ctx): Promise<Response> {
	const slotId = requireUuid(ctx.params.slotId);
	const [cheers, mine, comments] = await ctx.env.DB.batch([
		ctx.env.DB.prepare("SELECT count(*) AS count FROM pint_cheers WHERE pint_slot_id = ?").bind(slotId),
		ctx.env.DB.prepare("SELECT 1 AS yes FROM pint_cheers WHERE pint_slot_id = ? AND user_id = ?").bind(
			slotId,
			ctx.user?.id ?? "",
		),
		ctx.env.DB.prepare(`${COMMENT_SELECT} WHERE m.pint_slot_id = ? ORDER BY m.created_at ASC`).bind(slotId),
	]);
	return json({
		cheers_count: (cheers.results[0] as { count: number }).count,
		has_cheered: mine.results.length > 0,
		comments: (comments.results as Array<Record<string, unknown> & { display_name: unknown; avatar_url: unknown }>).map(
			shapeComment,
		),
	});
}

async function addCheer(ctx: Ctx): Promise<Response> {
	const user = requireUser(ctx);
	const slot = await getSlotOwner(ctx.env.DB, requireUuid(ctx.params.slotId));
	const result = await ctx.env.DB.prepare(
		"INSERT OR IGNORE INTO pint_cheers (id, pint_slot_id, user_id) VALUES (?, ?, ?)",
	)
		.bind(crypto.randomUUID(), slot.id, user.id)
		.run();
	if (result.meta.changes > 0 && slot.user_id !== user.id) {
		await notificationStatement(ctx.env.DB, slot.user_id, user.id, "like", slot.project_id, slot.id).run();
	}
	return new Response(null, { status: 204 });
}

async function removeCheer(ctx: Ctx): Promise<Response> {
	const user = requireUser(ctx);
	const slotId = requireUuid(ctx.params.slotId);
	await ctx.env.DB.prepare("DELETE FROM pint_cheers WHERE pint_slot_id = ? AND user_id = ?").bind(slotId, user.id).run();
	return new Response(null, { status: 204 });
}

async function addComment(ctx: Ctx): Promise<Response> {
	const user = requireUser(ctx);
	const slot = await getSlotOwner(ctx.env.DB, requireUuid(ctx.params.slotId));
	const body = await readJson<{ content?: unknown }>(ctx.request);
	const content = requireText(body.content, "content", 2000);
	const id = crypto.randomUUID();

	const statements = [
		ctx.env.DB.prepare("INSERT INTO pint_comments (id, pint_slot_id, user_id, content) VALUES (?, ?, ?, ?)").bind(
			id,
			slot.id,
			user.id,
			content,
		),
	];
	if (slot.user_id !== user.id) {
		statements.push(notificationStatement(ctx.env.DB, slot.user_id, user.id, "comment", slot.project_id, slot.id));
	}
	await ctx.env.DB.batch(statements);

	const row = await ctx.env.DB.prepare(`${COMMENT_SELECT} WHERE m.id = ?`)
		.bind(id)
		.first<Record<string, unknown> & { display_name: unknown; avatar_url: unknown }>();
	return json(shapeComment(row!), 201);
}

async function requireOwnComment(ctx: Ctx, userId: string): Promise<string> {
	const commentId = requireUuid(ctx.params.commentId);
	const comment = await ctx.env.DB.prepare("SELECT user_id FROM pint_comments WHERE id = ?")
		.bind(commentId)
		.first<{ user_id: string }>();
	if (!comment) throw new HttpError(404, "Comment not found");
	if (comment.user_id !== userId) throw new HttpError(403, "You can only change your own comments");
	return commentId;
}

async function updateComment(ctx: Ctx): Promise<Response> {
	const user = requireUser(ctx);
	const commentId = await requireOwnComment(ctx, user.id);
	const body = await readJson<{ content?: unknown }>(ctx.request);
	const content = requireText(body.content, "content", 2000);
	const updatedAt = new Date().toISOString();
	await ctx.env.DB.prepare("UPDATE pint_comments SET content = ?, updated_at = ? WHERE id = ?")
		.bind(content, updatedAt, commentId)
		.run();
	return json({ id: commentId, content, updated_at: updatedAt });
}

async function deleteComment(ctx: Ctx): Promise<Response> {
	const user = requireUser(ctx);
	const commentId = await requireOwnComment(ctx, user.id);
	await ctx.env.DB.prepare("DELETE FROM pint_comments WHERE id = ?").bind(commentId).run();
	return new Response(null, { status: 204 });
}

// ---- 알림 ----

async function listNotifications(ctx: Ctx): Promise<Response> {
	const user = requireUser(ctx);
	const { results } = await ctx.env.DB.prepare(
		`SELECT n.id, n.type, n.created_at, n.read, n.project_id, n.slot_id,
		        sp.display_name AS sender_name, sp.avatar_url AS sender_avatar,
		        p.name AS project_name, s.slot_number
		 FROM notifications n
		 LEFT JOIN profiles sp ON sp.id = n.sender_id
		 LEFT JOIN projects p ON p.id = n.project_id
		 LEFT JOIN pint_slots s ON s.id = n.slot_id
		 WHERE n.recipient_id = ?
		 ORDER BY n.created_at DESC
		 LIMIT 20`,
	)
		.bind(user.id)
		.all<{
			id: string;
			type: string;
			created_at: string;
			read: number;
			project_id: string | null;
			slot_id: string | null;
			sender_name: string | null;
			sender_avatar: string | null;
			project_name: string | null;
			slot_number: number | null;
		}>();
	return json(
		results.map((n) => ({
			id: n.id,
			type: n.type,
			created_at: n.created_at,
			read: n.read === 1,
			project_id: n.project_id,
			slot_id: n.slot_id,
			sender: { display_name: n.sender_name ?? "Unknown", avatar_url: n.sender_avatar },
			project: { name: n.project_name ?? "Project" },
			pint_slots: { slot_number: n.slot_number ?? 0 },
		})),
	);
}

async function markNotificationsRead(ctx: Ctx): Promise<Response> {
	const user = requireUser(ctx);
	await ctx.env.DB.prepare("UPDATE notifications SET read = 1 WHERE recipient_id = ? AND read = 0").bind(user.id).run();
	return new Response(null, { status: 204 });
}

// ---- 라우터 ----

type Handler = (ctx: Ctx) => Promise<Response>;
const routes: Array<[string, RegExp, Handler]> = [
	["GET", /^\/me\/projects$/, listMyProjects],
	["POST", /^\/projects$/, createProject],
	["GET", /^\/projects\/(?<projectId>[^/]+)$/, getProject],
	["PATCH", /^\/projects\/(?<projectId>[^/]+)$/, updateProject],
	["DELETE", /^\/projects\/(?<projectId>[^/]+)$/, deleteProject],
	["GET", /^\/projects\/(?<projectId>[^/]+)\/participants$/, listParticipants],
	["POST", /^\/projects\/(?<projectId>[^/]+)\/join$/, joinProject],
	["DELETE", /^\/projects\/(?<projectId>[^/]+)\/participants\/(?<userId>[^/]+)$/, removeParticipant],
	["GET", /^\/projects\/(?<projectId>[^/]+)\/slots$/, listSlots],
	["POST", /^\/projects\/(?<projectId>[^/]+)\/slots$/, createSlot],
	["PUT", /^\/projects\/(?<projectId>[^/]+)\/slots\/(?<slotNumber>\d+)\/photo$/, uploadPhoto],
	["GET", /^\/photos\/(?<key>.+)$/, servePhoto],
	["GET", /^\/slots\/(?<slotId>[^/]+)\/interactions$/, getInteractions],
	["POST", /^\/slots\/(?<slotId>[^/]+)\/cheers$/, addCheer],
	["DELETE", /^\/slots\/(?<slotId>[^/]+)\/cheers$/, removeCheer],
	["POST", /^\/slots\/(?<slotId>[^/]+)\/comments$/, addComment],
	["PATCH", /^\/comments\/(?<commentId>[^/]+)$/, updateComment],
	["DELETE", /^\/comments\/(?<commentId>[^/]+)$/, deleteComment],
	["GET", /^\/notifications$/, listNotifications],
	["POST", /^\/notifications\/read$/, markNotificationsRead],
];

export async function handleApi(request: Request, env: Env, waitUntil: Ctx["waitUntil"]): Promise<Response | null> {
	const { pathname } = new URL(request.url);
	for (const [method, pattern, handler] of routes) {
		if (method !== request.method) continue;
		const match = pattern.exec(pathname);
		if (!match) continue;
		try {
			const user = pattern.source.startsWith("^\\/photos") ? null : await getSessionUser(request, env);
			return await handler({ request, env, params: match.groups ?? {}, user, waitUntil });
		} catch (error) {
			if (error instanceof HttpError) return errorResponse(error.message, error.status);
			throw error;
		}
	}
	return null;
}
