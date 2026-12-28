import { redirect } from "next/navigation";
import ListaValoresManager from "@/components/admin/ListaValoresManager";
import { getPerfilActual } from "@/lib/admin/auth";
import { getListaValoresAdmin } from "@/lib/lista-valores";

export default async function AdminListaValoresPage() {
  const perfil = await getPerfilActual();
  if (perfil && !["administrador", "supervisor"].includes(perfil.rol)) redirect("/admin");
  const { barrios, config } = await getListaValoresAdmin();
  return (
    <div>
      <h1 className="font-display text-2xl font-bold text-brand-black">Lista de valores</h1>
      <p className="mt-1 text-sm text-brand-black/60">
        Lo que guardás acá cambia el PDF para clientes, el mapa de ubicaciones y los valores que usa el asistente de IA. Los links no cambian.
      </p>
      <div className="mt-8">
        <ListaValoresManager barrios={barrios} config={config ?? { periodo: "", nota: "" }} />
      </div>
    </div>
  );
}
