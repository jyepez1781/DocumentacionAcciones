/** Llama a la API del servidor y convierte los fallos en mensajes legibles. */
export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('No hay conexión con el servidor.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || `El servidor respondió con un error (${response.status}).`);
  return data as T;
}
