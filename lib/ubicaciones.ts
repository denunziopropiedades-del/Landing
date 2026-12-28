/** Barrios de la lista de valores: un pin de color por cada uno en /ubicaciones. */
export type UbicacionBarrio = {
  slug: string;
  numero: number;
  nombre: string;
  zona: string;
  medida: string;
  color: string;
  lat: number;
  lng: number;
  /** Link de Google Maps que usa la lista de valores. */
  maps: string;
};

export const UBICACIONES: UbicacionBarrio[] = [
  { slug: "ayres-etapa-1", numero: 1, nombre: "Ayres de Guernica Etapa 1", zona: "Guernica · Pte. Perón", medida: "Desde 10 x 30 m", color: "#b8860b", lat: -34.897889, lng: -58.324028, maps: "https://maps.app.goo.gl/4CPgvTWXsSDmHQrt9" },
  { slug: "ayres-etapa-2", numero: 2, nombre: "Ayres de Guernica Etapa 2", zona: "Guernica · Pte. Perón", medida: "Desde 10 x 30 m", color: "#e8590c", lat: -34.89603, lng: -58.332044, maps: "https://maps.app.goo.gl/wREvK2ycvZJeq9PN9" },
  { slug: "las-margaritas", numero: 3, nombre: "Las Margaritas", zona: "Guernica · Pte. Perón", medida: "15 x 40 m", color: "#c2255c", lat: -34.897545, lng: -58.322926, maps: "https://maps.app.goo.gl/9L5kV3hXvbBLDJpY7" },
  { slug: "las-perdices", numero: 4, nombre: "Las Perdices", zona: "Guernica · Pte. Perón", medida: "Desde 300 m²", color: "#2b8a3e", lat: -34.980843, lng: -58.45074, maps: "https://maps.app.goo.gl/YtzqpkKyS1qMb2b76" },
  { slug: "arroyos-de-san-vicente", numero: 5, nombre: "Arroyos de San Vicente", zona: "San Vicente", medida: "20 x 30 m", color: "#1971c2", lat: -35.060793, lng: -58.490127, maps: "https://maps.app.goo.gl/rx7YYixnyj5rhrmY7" },
  { slug: "el-viejo-ombu", numero: 6, nombre: "El Viejo Ombú", zona: "San Vicente", medida: "20 x 30 m", color: "#6741d9", lat: -35.054756, lng: -58.481446, maps: "https://maps.app.goo.gl/w56y6pWXhtvcDkM79" },
  { slug: "las-liebres", numero: 7, nombre: "Las Liebres", zona: "San Vicente", medida: "Desde 700 m²", color: "#0c8599", lat: -34.97501, lng: -58.431572, maps: "https://maps.app.goo.gl/JF6KQre1bMkT2nyBA" },
  { slug: "ministro-rivadavia", numero: 8, nombre: "Ministro Rivadavia", zona: "Almirante Brown", medida: "Desde 600 m²", color: "#e03131", lat: -34.855535, lng: -58.312206, maps: "https://maps.app.goo.gl/tgaKrEQBEpQowE6t7" },
  { slug: "san-ismael", numero: 9, nombre: "San Ismael", zona: "Florencio Varela", medida: "12 x 31 m", color: "#7a4a1d", lat: -34.953498, lng: -58.267073, maps: "https://maps.app.goo.gl/63BwkDZSAafepZPy9" },
];
