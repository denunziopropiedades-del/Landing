import { createHmac, timingSafeEqual } from "node:crypto";
import { sitio } from "@/lib/docs-clientes/compartido";

/** Clave para firmar los links públicos de la ficha de venta (distinto del link privado del propietario). */
function secreto() {
  return process.env.TASADOR_FICHA_SECRET ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "matulotes-dev";
}

function firma(id: string) {
  return createHmac("sha256", secreto()).update(`ficha-venta:${id}`).digest("base64url").slice(0, 22);
}

/** Token público de la ficha de venta: id de la tasación + firma. */
export function tokenFicha(id: string) {
  return `${id}.${firma(id)}`;
}

/** Devuelve el id de la tasación si el token es válido; si no, null. */
export function idDeTokenFicha(token: string): string | null {
  const m = /^([0-9a-f-]{36})\.([A-Za-z0-9_-]{22})$/.exec(token);
  if (!m) return null;
  const esperado = Buffer.from(firma(m[1]));
  const recibido = Buffer.from(m[2]);
  return esperado.length === recibido.length && timingSafeEqual(esperado, recibido) ? m[1] : null;
}

export function urlFicha(id: string) {
  return `${sitio()}/tasador/ficha/${tokenFicha(id)}`;
}
