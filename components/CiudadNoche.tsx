/**
 * Piezas del diseño "Ciudad de noche" (marca De Nunzio negro y dorado):
 * el isotipo (casa con torres) y el horizonte de edificios en línea dorada con ventanas encendidas.
 * Son dibujos fijos (sin JS); la ciudad se genera siempre igual a partir de una semilla.
 */

const DORADO = "#C9A24A";
const DORADO_CLARO = "#E6C77A";

/** Isotipo De Nunzio: casa con tres torres. */
export function Isotipo({ ancho = 48, color = DORADO, className }: { ancho?: number; color?: string; className?: string }) {
  const id = `isotipo-corte-${ancho}`;
  return (
    <svg width={ancho} height={Math.round((ancho * 98) / 120)} viewBox="0 0 120 98" aria-hidden className={className}>
      <defs>
        <mask id={id}>
          <rect x="0" y="0" width="120" height="98" fill="#fff" />
          <line x1="55.5" y1="6" x2="55.5" y2="72" stroke="#000" strokeWidth="1.2" />
          <line x1="74.5" y1="18" x2="74.5" y2="72" stroke="#000" strokeWidth="1.2" />
          <polyline points="4,68 60,34 116,68" fill="none" stroke="#000" strokeWidth="12" />
          <rect x="50" y="53" width="20" height="20" fill="#000" />
        </mask>
      </defs>
      <g mask={`url(#${id})`}>
        <rect x="31" y="28" width="13" height="44" fill={color} />
        <rect x="47" y="6" width="17" height="66" fill={color} />
        <rect x="67" y="18" width="15" height="54" fill={color} />
      </g>
      <polyline points="4,68 60,34 116,68" fill="none" stroke={color} strokeWidth="4" />
      <rect x="53" y="56" width="6" height="6" fill={color} />
      <rect x="61" y="56" width="6" height="6" fill={color} />
      <rect x="53" y="64" width="6" height="6" fill={color} />
      <rect x="61" y="64" width="6" height="6" fill={color} />
      <path d="M 14,88 Q 60,78 106,88" fill="none" stroke={color} strokeWidth="1.4" />
    </svg>
  );
}

// Generador pseudoaleatorio con semilla: la ciudad sale igual en el servidor y en el navegador.
function rng(semilla: number) {
  let s = semilla >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Horizonte de edificios dorados con ventanas encendidas (1440 de ancho, se recorta a los costados). */
export function Horizonte({
  alto = 300,
  semilla = 41,
  densidad = 0.38,
  minimo = 80,
  className,
}: {
  alto?: number;
  semilla?: number;
  densidad?: number;
  minimo?: number;
  className?: string;
}) {
  const r = rng(semilla);
  const entre = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  const edificios: { x: number; w: number; h: number; ventanas: [number, number][] }[] = [];
  let x = 0;
  while (x < 1440) {
    const w = entre(36, 80);
    const h = entre(minimo, alto - 10);
    const ventanas: [number, number][] = [];
    for (let wy = alto - h + 12; wy < alto - 14; wy += 17) {
      for (let wx = x + 7; wx < x + w - 8; wx += 13) if (r() < densidad) ventanas.push([wx, wy]);
    }
    edificios.push({ x, w, h, ventanas });
    x += w + entre(2, 10);
  }
  return (
    <svg
      viewBox={`0 0 1440 ${alto}`}
      preserveAspectRatio="xMidYMax slice"
      aria-hidden
      className={className}
      style={{ display: "block", width: "100%", height: alto }}
    >
      {edificios.map((e) => (
        <g key={e.x}>
          <rect x={e.x} y={alto - e.h} width={e.w} height={e.h} fill="#141210" stroke={DORADO} strokeWidth="1.2" />
          {e.ventanas.map(([vx, vy]) => (
            <rect key={`${vx}-${vy}`} x={vx} y={vy} width="5" height="7" fill={DORADO_CLARO} />
          ))}
        </g>
      ))}
      <line x1="0" y1={alto - 0.5} x2="1440" y2={alto - 0.5} stroke={DORADO_CLARO} strokeWidth="1" />
    </svg>
  );
}
