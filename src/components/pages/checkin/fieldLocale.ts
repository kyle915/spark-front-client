import { useEffect, useState } from "react";

export type FieldLang = "en" | "es";

const STORAGE_KEY = "spark.field.lang";
const EVENT_NAME = "spark:field-lang";

export function readFieldLang(): FieldLang {
  try {
    if (typeof window === "undefined") return "en";
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "es" || saved === "en") return saved;
  } catch {
    /* ignore storage restrictions */
  }
  return "en";
}

export function writeFieldLang(lang: FieldLang): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, lang);
      window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: lang }));
    }
  } catch {
    /* ignore storage restrictions */
  }
}

export function useFieldLocale(): readonly [FieldLang, (next: FieldLang) => void] {
  const [lang, setLang] = useState<FieldLang>(() => readFieldLang());

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onChange = (e: Event) => {
      const next = (e as CustomEvent<FieldLang>).detail;
      if (next === "en" || next === "es") setLang(next);
    };
    window.addEventListener(EVENT_NAME, onChange);
    return () => window.removeEventListener(EVENT_NAME, onChange);
  }, []);

  const update = (next: FieldLang) => {
    setLang(next);
    writeFieldLang(next);
  };

  return [lang, update] as const;
}

export const FIELD_ES: Record<string, string> = {
  // Check-In PWA & Wake Lock & Install & Queue
  "Live shift counter": "Contador de turno en vivo",
  "Keep screen awake": "Mantener pantalla encendida",
  "Screen awake": "Pantalla encendida",
  "Expand": "Expandir",
  "Collapse": "Ocultar",
  "Add to Home Screen": "Agregar a pantalla de inicio",
  "Install Spark Check-In for instant 1-tap access & offline shifts.":
    "Instala Spark Check-In para acceso en 1 toque y turnos sin conexión.",
  "Install": "Instalar",
  "On iPhone: tap Share then \"Add to Home Screen\".":
    "En iPhone: toca Compartir y luego \"Agregar a inicio\".",
  "Dismiss": "Cerrar",
  "Offline upload queue": "Cola de carga sin conexión",
  "Retry all now": "Reintentar todo ahora",
  "Retrying…": "Reintentando…",
  "Pending sync": "Pendiente de sincronizar",
  "All caught up — nothing waiting to upload.":
    "Todo al día — no hay elementos pendientes.",
  "Running late / Need backup": "Llego tarde / Necesito reemplazo",
  "Running late": "Llego tarde",
  "Need backup / Can't make it": "Necesito reemplazo / No puedo asistir",
  "How many minutes late?": "¿Cuántos minutos de retraso?",
  "Also alert backup ambassadors": "Avisar también a embajadores de respaldo",
  "Optional note for Ignite Ops…": "Nota opcional para operaciones de Ignite…",
  "Notify Ignite Ops": "Avisar a Ignite Ops",
  "Sending alert…": "Enviando aviso…",
  "Cancel": "Cancelar",
  // Store Prep Kit & Onsite Contact & Demo Kit
  "Store Prep Kit": "Kit de preparación de tienda",
  "Store Cheat Sheet": "Guía rápida de la tienda",
  "Onsite Store Manager": "Gerente de tienda en sitio",
  "Call": "Llamar",
  "Assigned Demo Kit": "Kit de demo asignado",
  "Confirm kit received": "Confirmar kit recibido",
  "Confirming…": "Confirmando…",
  "Kit receipt confirmed": "Recepción de kit confirmada",
  "Return due": "Devolución pendiente",
  // Check-In core nav/buttons
  "Clock in": "Marcar entrada",
  "Clock out": "Marcar salida",
  "Save draft": "Guardar borrador",
  "Submit recap": "Enviar reporte",
  "Log a shopper quote": "Guardar comentario de comprador",
  "Dictate": "Dictar",
  "Listening…": "Escuchando…",
  "Add quote": "Agregar cita",
  // Training Hub
  "Guide & SKUs": "Guía y productos",
  "FAQs & Ask AI": "Preguntas y coach IA",
  "Readiness Check": "Verificación y credenciales",
  "Brand Talking Points": "Puntos clave de la marca",
  "Active SKUs": "Productos activos",
  "Training Resources": "Recursos de capacitación",
  "Ask AI Brand Coach": "Preguntar al coach IA de marca",
  "Ask a product question…": "Haz una pregunta sobre el producto…",
  "Ask": "Preguntar",
  "Thinking…": "Pensando…",
  "Search shopper FAQs…": "Buscar preguntas frecuentes…",
  "Shopper FAQs": "Preguntas frecuentes de compradores",
  "Your Info": "Tus datos",
  "Full name": "Nombre completo",
  "Email": "Correo electrónico",
  "Phone": "Teléfono",
  "Check status": "Ver estado",
  "Offline copy": "Copia sin conexión",
  "Compliance Credentials": "Credenciales de cumplimiento",
  "Upload credential": "Subir credencial",
  // External agency submit
  "Submit Field Recap": "Enviar reporte de campo",
  "Uploading recap & proof…": "Subiendo reporte y comprobantes…",
  "Draft saved on this device": "Borrador guardado en este dispositivo",
  "Clear draft": "Borrar borrador",
};

/** Translate a field-app label; English default is always returned verbatim. */
export function tf(lang: FieldLang, english: string): string {
  if (lang === "en") return english;
  return FIELD_ES[english] ?? english;
}
