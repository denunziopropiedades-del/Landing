"use client";

import { useEffect, useRef, useState } from "react";
import { Cormorant_Garamond, Jost } from "next/font/google";
import { INTRO_CSS, INTRO_HTML } from "./introCiudadLoteo";

/**
 * Intro de la portada — "Ciudad y loteo" (marca negro y dorado):
 * se dibuja una grilla de lotes en perspectiva, suben los edificios, se prenden las
 * ventanas, los lotes se pintan de dorado y aparece el logo DE NUNZIO. Dura 5 segundos.
 * Se ve una sola vez por visitante (localStorage) y se puede saltear con el botón o Escape.
 * El script en línea la oculta antes de pintar si ya se vio, así no hay parpadeo.
 */
const serif = Cormorant_Garamond({ subsets: ["latin"], weight: ["500", "600", "700"], style: ["normal", "italic"], variable: "--font-intro-serif", display: "swap" });
const sans = Jost({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-intro-sans", display: "swap" });

const CLAVE = "denunzio-intro-ciudad-vista";
// La escena termina sola a los ~5 s (la animación ya funde a negro); ahí se entra al sitio.
const DURACION_MS = 5000;

export default function IntroPortada() {
  const [estado, setEstado] = useState<"corriendo" | "saliendo" | "fin">("corriendo");
  const salio = useRef(false);
  const escena = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let vista = false;
    try {
      vista = localStorage.getItem(CLAVE) === "1";
    } catch {}
    if (vista || document.documentElement.classList.contains("intro-vista")) {
      setEstado("fin");
      return;
    }
    // Quien pidió menos movimiento entra directo, sin animación.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      entrar();
      return;
    }
    document.documentElement.style.overflow = "hidden";
    // Horizontal: la escena cubre la pantalla. Celular parado: se ve el centro (logo y lotes) a todo el ancho.
    const ajustar = () => {
      const w = window.innerWidth, h = window.innerHeight;
      const escala = w >= h ? Math.max(w / 1280, h / 720) : w / 760;
      escena.current?.style.setProperty("transform", `scale(${escala})`);
    };
    ajustar();
    window.addEventListener("resize", ajustar);
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && entrar();
    window.addEventListener("keydown", tecla);
    const auto = setTimeout(entrar, DURACION_MS);
    return () => {
      clearTimeout(auto);
      window.removeEventListener("resize", ajustar);
      window.removeEventListener("keydown", tecla);
      document.documentElement.style.overflow = "";
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function entrar() {
    if (salio.current) return;
    salio.current = true;
    try {
      localStorage.setItem(CLAVE, "1");
    } catch {}
    setEstado("saliendo");
    document.documentElement.style.overflow = "";
    setTimeout(() => setEstado("fin"), 450);
  }

  if (estado === "fin") return null;

  return (
    <>
      <script
        dangerouslySetInnerHTML={{
          __html: `try{if(localStorage.getItem("${CLAVE}")==="1")document.documentElement.classList.add("intro-vista")}catch(e){}`,
        }}
      />
      <style>{CSS + INTRO_CSS}</style>
      <div
        id="intro-portada"
        role="dialog"
        aria-modal="true"
        aria-label="Bienvenida — De Nunzio Negocios Inmobiliarios"
        className={`${serif.variable} ${sans.variable} ${estado === "saliendo" ? "intro-salida" : ""}`}
      >
        <div ref={escena} className="intro-escena" aria-hidden dangerouslySetInnerHTML={{ __html: INTRO_HTML }} />
        <button type="button" onClick={entrar} className="intro-saltar">
          Saltar intro
        </button>
      </div>
    </>
  );
}

const CSS = `
.intro-vista #intro-portada{display:none}
#intro-portada{position:fixed;inset:0;z-index:100;background:#0D0D0D;overflow:hidden;display:flex;align-items:center;justify-content:center;color:#F2EBDD;font-family:var(--font-intro-sans),'Jost',sans-serif}
#intro-portada.intro-salida{animation:intro-out .45s ease-in forwards}
/* La escena mide 1280×720: cubre la pantalla en horizontal y entra entera en celulares parados. */
.intro-escena{position:relative;flex:none;width:1280px;height:720px;transform-origin:50% 50%}
.intro-saltar{position:absolute;top:max(16px,env(safe-area-inset-top));right:16px;z-index:3;padding:10px 18px;min-height:44px;
  font:600 12px/1 var(--font-intro-sans),system-ui,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#E6C77A;
  background:rgba(13,13,13,.6);border:1px solid rgba(201,162,74,.6);cursor:pointer}
.intro-saltar:hover{color:#F2EBDD;border-color:#C9A24A}
@keyframes intro-out{to{opacity:0}}
`;
