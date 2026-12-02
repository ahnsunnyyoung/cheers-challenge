import { handleApi } from "./api";
import { handleGoogleCallback, handleLogout, handleMe, startGoogleLogin } from "./auth";
import { corsHeaders, errorResponse, withCors } from "./http";

async function route(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
	const { pathname } = new URL(request.url);
	const method = request.method;

	if (method === "GET" && pathname === "/auth/google/start") return startGoogleLogin(request, env);
	if (method === "GET" && pathname === "/auth/google/callback") return handleGoogleCallback(request, env);
	if (method === "GET" && pathname === "/auth/me") return handleMe(request, env);
	if (method === "POST" && pathname === "/auth/logout") return handleLogout(request, env);

	const response = await handleApi(request, env, (promise) => ctx.waitUntil(promise));
	return response ?? errorResponse("Not found", 404);
}

export default {
	async fetch(request, env, ctx): Promise<Response> {
		if (request.method === "OPTIONS") {
			return new Response(null, { status: 204, headers: corsHeaders(env) });
		}
		return withCors(await route(request, env, ctx), env);
	},
} satisfies ExportedHandler<Env>;
