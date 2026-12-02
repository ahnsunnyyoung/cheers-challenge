export function json(data: unknown, status = 200, headers: HeadersInit = {}): Response {
	return new Response(JSON.stringify(data), {
		status,
		headers: { "Content-Type": "application/json", ...headers },
	});
}

export function errorResponse(message: string, status: number): Response {
	return json({ error: message }, status);
}

export function corsHeaders(env: Env): Record<string, string> {
	return {
		"Access-Control-Allow-Origin": env.FRONTEND_ORIGIN,
		"Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
		"Access-Control-Allow-Headers": "Authorization, Content-Type",
		"Access-Control-Max-Age": "86400",
		Vary: "Origin",
	};
}

export function withCors(response: Response, env: Env): Response {
	const result = new Response(response.body, response);
	for (const [key, value] of Object.entries(corsHeaders(env))) {
		result.headers.set(key, value);
	}
	return result;
}

export function getCookie(request: Request, name: string): string | null {
	const header = request.headers.get("Cookie");
	if (!header) return null;
	for (const part of header.split(";")) {
		const [key, ...rest] = part.trim().split("=");
		if (key === name) return rest.join("=");
	}
	return null;
}

export function randomToken(bytes = 32): string {
	const buffer = crypto.getRandomValues(new Uint8Array(bytes));
	return btoa(String.fromCharCode(...buffer)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function sha256(value: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
