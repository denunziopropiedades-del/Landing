import { redirect } from "next/navigation";
import FondoComercio from "@/components/admin/FondoComercio";
import { getPerfilActual } from "@/lib/admin/auth";

export default async function AdminFondoComercioPage() {
  const actual = await getPerfilActual();
  if (actual && actual.rol === "vendedor") redirect("/admin");

  return (
    <div>
      <h1 className="font-display text-2xl font-bold text-brand-black">Fondo de comercio</h1>
      <p className="mt-1 text-sm text-brand-black/60">
        Guía para tasar y transferir un negocio en marcha: qué datos y papeles pedir, cómo se calcula el valor y los pasos de la Ley 11.867.
      </p>
      <div className="mt-8">
        <FondoComercio />
      </div>
    </div>
  );
}
