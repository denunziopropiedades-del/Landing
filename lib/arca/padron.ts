import type { SupabaseClient } from "@supabase/supabase-js";
import { leerConfig, type EntornoArca } from "@/lib/arca/config";
import { obtenerTicket } from "@/lib/arca/wsaa";
import { cuitValido } from "@/lib/arca/facturas";
import { escapar, fault, postSoap, tag, tags } from "@/lib/arca/soap";

/**
 * Consulta al Padrón de ARCA (ws_sr_padron_a13): con un CUIT/CUIL trae nombre o razón social
 * y domicilio fiscal; con un DNI busca primero los CUIT/CUIL asociados.
 * Requiere la relación "Servicio Consulta Padron A13" para el computador fiscal "matulotes".
 */

const SERVICIO = "ws_sr_padron_a13";
const URL_A13: Record<EntornoArca, string> = {
  homologacion: "https://awshomo.afip.gov.ar/sr-padron/webservices/personaServiceA13",
  produccion: "https://aws.afip.gov.ar/sr-padron/webservices/personaServiceA13",
};

export type PersonaPadron = {
  cuit: string;
  nombre: string;
  tipoPersona: "FISICA" | "JURIDICA" | string;
  estado: string | null;
  domicilio: string | null;
  docTipo: 80 | 86;
};

export type ResultadoPadron =
  | { ok: true; personas: PersonaPadron[] }
  | { ok: false; error: string };

function sobre(metodo: string, campos: Record<string, string>) {
  const cuerpo = Object.entries(campos)
    .map(([k, v]) => `<${k}>${escapar(v)}</${k}>`)
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:a13="http://a13.soap.ws.server.puc.sr/"><soapenv:Header/><soapenv:Body><a13:${metodo}>${cuerpo}</a13:${metodo}></soapenv:Body></soapenv:Envelope>`;
}

function titulo(s: string) {
  return s
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(^|[\s.'-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase());
}

function armarDomicilio(xmlPersona: string): string | null {
  const doms = tags(xmlPersona, "domicilio");
  const fiscal = doms.find((d) => /FISCAL/i.test(tag(d, "tipoDomicilio") ?? "")) ?? doms[0];
  if (!fiscal) return null;
  const partes = [
    tag(fiscal, "direccion"),
    tag(fiscal, "localidad"),
    tag(fiscal, "descripcionProvincia"),
    tag(fiscal, "codigoPostal") ? `CP ${tag(fiscal, "codigoPostal")}` : null,
  ]
    .filter((p): p is string => !!p && !!p.trim())
    .map((p) => titulo(p));
  return partes.length ? partes.join(", ") : null;
}

async function llamar(a: SupabaseClient, metodo: string, campos: Record<string, string>) {
  const config = await leerConfig(a);
  // El padrón se consulta siempre en producción: es el que tiene los datos reales.
  const entorno: EntornoArca = "produccion";
  const ticket = await obtenerTicket(a, entorno, config.cuit, SERVICIO);
  const xml = await postSoap(
    URL_A13[entorno],
    "",
    sobre(metodo, { token: ticket.token, sign: ticket.sign, cuitRepresentada: config.cuit, ...campos }),
    15000
  );
  return xml;
}

async function personaPorCuit(a: SupabaseClient, cuit: string): Promise<PersonaPadron | null> {
  const xml = await llamar(a, "getPersona", { idPersona: cuit });
  const error = fault(xml);
  if (error) {
    if (/no existe|inexistente|not found/i.test(error)) return null;
    throw new Error(error);
  }
  const p = tag(xml, "persona");
  if (!p) return null;
  const tipoPersona = tag(p, "tipoPersona") ?? "";
  const razon = tag(p, "razonSocial");
  const nombre = razon?.trim()
    ? razon.trim().toUpperCase()
    : [tag(p, "apellido"), tag(p, "nombre")].filter(Boolean).join(" ").trim().toUpperCase();
  const tipoClave = tag(p, "tipoClave") ?? "";
  return {
    cuit,
    nombre,
    tipoPersona,
    estado: tag(p, "estadoClave"),
    domicilio: armarDomicilio(p),
    docTipo: /CUIL/i.test(tipoClave) ? 86 : 80,
  };
}

async function cuitsPorDni(a: SupabaseClient, dni: string): Promise<string[]> {
  const xml = await llamar(a, "getIdPersonaListByDocumento", { documento: dni });
  const error = fault(xml);
  if (error) {
    if (/no existe|inexistente|no se encontr|not found/i.test(error)) return [];
    throw new Error(error);
  }
  return [...new Set(tags(xml, "idPersona").map((v) => v.replace(/\D/g, "")).filter((v) => v.length === 11))];
}

function mensajeError(err: unknown) {
  const m = (err as Error)?.message ?? String(err);
  if (/notAuthorized|no autorizado|Computador no autorizado|cms.cert.untrusted|coe.notAuthorized/i.test(m)) {
    return "ARCA no autorizó la consulta al padrón: falta la relación \"Servicio Consulta Padron A13\" para el computador fiscal matulotes.";
  }
  return `No se pudo consultar el padrón de ARCA: ${m}`;
}

/** Busca por DNI (7-8 dígitos) o CUIT/CUIL (11 dígitos). */
export async function consultarPadron(a: SupabaseClient, documento: string): Promise<ResultadoPadron> {
  const nro = (documento ?? "").replace(/\D/g, "");
  try {
    if (nro.length === 11) {
      if (!cuitValido(nro)) return { ok: false, error: "El CUIT/CUIL no es válido (revisá el dígito verificador)." };
      const p = await personaPorCuit(a, nro);
      return p ? { ok: true, personas: [p] } : { ok: true, personas: [] };
    }
    if (nro.length === 7 || nro.length === 8) {
      const cuits = await cuitsPorDni(a, nro);
      const personas = (await Promise.all(cuits.slice(0, 5).map((c) => personaPorCuit(a, c)))).filter(
        (p): p is PersonaPadron => p !== null
      );
      return { ok: true, personas };
    }
    return { ok: false, error: "Ingresá un DNI (7 u 8 números) o un CUIT/CUIL (11 números)." };
  } catch (err) {
    console.error("Error consultando el padrón de ARCA", err);
    return { ok: false, error: mensajeError(err) };
  }
}
