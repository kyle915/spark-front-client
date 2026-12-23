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
  // Store Prep Kit
  "Store Prep Kit": "Kit de preparación de tienda",
  "Store Cheat Sheet": "Guía rápida de la tienda",
  // Check-In core nav/buttons
  "Check in": "Registrar llegada",
  "Check out": "Registrar salida",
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
  // RecapCompletionBar & RecapCompletenessChecklist & PhotoQualityWarnings
  "Recap completion progress": "Progreso del reporte",
  "Next needed": "Siguiente pendiente",
  "Before you submit": "Antes de enviar",
  "Everything's filled in — ready to submit.":
    "Todo está completo — listo para enviar.",
  "Tap one to jump to it. You can still submit with photos missing.":
    "Toca uno para ir directo. Aún puedes enviar si faltan fotos.",
  "Tap one to jump to it.": "Toca uno para ir directo.",
  "Check these photos while you're still here":
    "Revisa estas fotos mientras sigues aquí",
  "Photo": "Foto",
  "Retake": "Volver a tomar",
  "Keep": "Conservar",
  "Replace": "Reemplazar",
  "Remove": "Eliminar",
  "Retry": "Reintentar",
  // PhotoBucketZone & PhotoGrid & framing guides
  "Upload photos": "Subir fotos",
  "+ Upload photo": "+ Subir foto",
  "+ Upload media": "+ Subir multimedia",
  "Take photo": "Tomar foto",
  "Take photo/video": "Tomar foto/video",
  "Add from library": "Agregar de galería",
  "Add media from library": "Agregar de galería",
  "Mandatory": "Obligatoria",
  "Required": "Requerida",
  "Suggested": "Sugerida",
  "See example": "Ver ejemplo",
  "Hide example": "Ocultar ejemplo",
  "Good framing example": "Ejemplo de buen encuadre",
  "Table setup": "Mesa montada",
  "Before & after shelf": "Anaquel antes y después",
  "Clear receipt": "Recibo legible",
  "Consumer sampling": "Degustación",
  "Frame the full table, signage, and product display straight-on.":
    "Encuadra la mesa completa, el cartel y los productos de frente.",
  "Shoot eye-level straight-on so facings and stock levels are clear.":
    "Toma de frente a la altura de los ojos para ver el frente y el inventario.",
  "Lay one flat receipt on a dark surface with all four corners and the total visible.":
    "Coloca un recibo plano con las cuatro esquinas y el total visibles.",
  "Capture shoppers holding the product with good lighting and visible branding.":
    "Muestra a los compradores sosteniendo el producto con buena luz y marca visible.",
  "Hide photos": "Ocultar fotos",
  "View or edit photos": "Ver o editar fotos",
  "Move": "Mover",
  "Move photo to another group": "Mover foto a otro grupo",
  "Switches right away — no re-upload needed.":
    "Cambia al instante — sin volver a subir.",
  "Current": "Actual",
  "Move here →": "Mover aquí →",
  "Waiting": "En espera",
  "Uploading": "Subiendo",
  "Failed": "Falló",
  "Queued offline — uploads when back online":
    "En cola sin conexión — se sube al volver la señal",
  "Upload failed — tap Retry": "Error al subir — toca Reintentar",
  "Remove photo": "Eliminar foto",
  "1 receipt per photo": "1 recibo por foto",
  "Remove this shot and upload a separate photo for each receipt.":
    "Elimina esta foto y sube una foto separada para cada recibo.",
  "Retake 1 receipt": "Tomar 1 recibo",
  "One receipt per photo. Add a separate photo for each receipt.":
    "Un recibo por foto. Agrega una foto separada para cada recibo.",
  "You can select many from your library. iPhone photos are fine.":
    "Puedes seleccionar varias de tu galería. Fotos de iPhone funcionan bien.",
  "You can select many photos or videos from your library.":
    "Puedes seleccionar varias fotos o videos de tu galería.",
  "Suggested demo photo slots": "Fotos sugeridas de la demo",
  // RecapForm headings, sections, and controls
  "Back": "Atrás",
  "Event recap": "Reporte del evento",
  "Add photos": "Agregar fotos",
  "Store": "Tienda",
  "Store name": "Nombre de la tienda",
  "Store #": "Núm. de tienda",
  "Store number (optional)": "Número de tienda (opcional)",
  "It's often on the receipt. Skip it if you're not sure.":
    "Suele estar en el recibo. Omítelo si no estás seguro.",
  "Spark already has this number. Change it if it's wrong.":
    "Spark ya tiene este número. Cámbialo si no es correcto.",
  "No store number (independent store)": "Sin número de tienda (independiente)",
  "Products sampled": "Productos degustados",
  "Units sold by product": "Unidades vendidas por producto",
  "Total engagements": "Interacciones totales",
  "Photos": "Fotos",
  "Mileage": "Millaje",
  "Details": "Detalles",
  "Samples": "Muestras",
  "Sales": "Ventas",
  "Recap sections": "Secciones del reporte",
  "Recap completion": "Avance del reporte",
  "Voice recap": "Reporte por voz",
  "Scan tally sheet": "Escanear hoja de conteo",
  "Saved ✓": "Guardado ✓",
  "Save photos": "Guardar fotos",
  "Save & send when back online": "Guardar y enviar al volver la señal",
  "Save & send later": "Guardar y enviar después",
  "Saving…": "Guardando…",
  "Saved": "Guardado",
  "Checking…": "Revisando…",
  "Submitting…": "Enviando…",
  "Submitted": "Enviado",
  "Corporate Card Used": "¿Usaste tarjeta corporativa?",
  "Yes": "Sí",
  "No": "No",
  "Choose…": "Elegir…",
  "One letter.": "Una letra.",
  "Search SKUs or brand line": "Buscar productos o línea",
  "Search SKUs or brand line…": "Buscar productos o línea…",
  "Put each shot in its own group so they land in the right place on the client report. You can pick multiple from your library.":
    "Pon cada foto en su grupo para que aparezca en el lugar correcto del reporte. Puedes elegir varias de tu galería.",
  "Take photos now or choose multiple from your library.":
    "Toma fotos ahora o elige varias de tu galería.",
  "Offline — your answers & photos stay saved on this device until signal returns.":
    "Sin conexión — tus respuestas y fotos se guardan en este dispositivo hasta que vuelva la señal.",
  "Remove failed": "Quitar fallidas",
  "Restore my answers": "Restaurar mis respuestas",
  "Start fresh": "Empezar de nuevo",
  "Loading voice recap…": "Cargando reporte por voz…",
  "The store clerk types a first name and last initial, then signs.":
    "El encargado escribe nombre y primera inicial del apellido, luego firma.",
  "Enter units sold for each flavor sampled during this event.":
    "Ingresa las unidades vendidas de cada sabor degustado en este evento.",
  "Select sampled flavors above or enter units sold per product below.":
    "Selecciona sabores arriba o ingresa las unidades vendidas por producto abajo.",
};

/** Translate a field-app label; English default is always returned verbatim. */
export function tf(lang: FieldLang, english: string): string {
  if (lang === "en") return english;
  return FIELD_ES[english] ?? english;
}
