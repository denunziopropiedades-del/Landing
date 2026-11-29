import { redirect } from "next/navigation";
import CajaManager from "@/components/admin/CajaManager";
import { getPerfilActual } from "@/lib/admin/auth";
import { getMovimientosCaja } from "@/lib/admin/caja-actions";
import { getProyectosAdmin } from "@/lib/admin/data";

export const dynamic = "force-dynamic";

export default async function AdminCajaPage() {
  const actual = await getPerfilActual();
  if (actual && actual.rol === "vendedor") redirect("/admin");

  const [{ movimientos, faltaTabla }, proyectos] = await Promise.all([getMovimientosCaja(), getProyectosAdmin()]);

  return (
    <div>
      <h1 className="font-display text-2xl font-bold text-brand-black">Gastos y flujo de caja</h1>
      <p className="mt-1 text-sm text-brand-black/60">
        Ingresos, gastos por categoría y extracciones bancarias, con el flujo de caja mes a mes.
      </p>
      {faltaTabla && (
        <p className="mt-4 rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900">
          Falta correr <b>sql-caja.sql</b> en Supabase (SQL Editor) para empezar a cargar movimientos.
        </p>
      )}
      <div className="mt-8">
        <CajaManager movimientos={movimientos} proyectos={proyectos.map((p) => ({ id: p.id, nombre: p.nombre }))} />
      </div>
    </div>
  );
}
