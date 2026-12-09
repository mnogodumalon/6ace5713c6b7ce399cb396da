/**
 * Required-field messages — WRITTEN BY THE BUILD AGENT, never by a heuristic.
 *
 * The layer knows two things about an empty required field: that it is
 * required and what its label is. Out of that it can only say „„Anreise" ist
 * ein Pflichtfeld". What the person should do instead („Bitte einen Gast
 * auswählen.") is meaning, and meaning is the agent's: the Phase-2 orchestrator
 * writes one short instruction per required field — what is needed, not why — to
 * `.intents-staging/messages.json`, the integration step validates it against
 * the app metadata and renders it into the block below. Scaffold updates keep
 * the block. Do not edit outside the markers.
 *
 * Every door reads this and nothing else: `useStepForm` (flows and public
 * pages), the generated {Entity}Dialog and the public form's server-error line.
 * A field without a sentence falls back to the label sentence — never to a
 * bare „Dieses Feld ist erforderlich".
 *
 * Required fields per entity (from the base view):
 *   - standorte: bezeichnung (Bezeichnung des Standorts)
 *   - bienenvoelker: volksname (Volksnummer oder Name), standort (Standort), status (Status)
 *   - stockarbeiten: volk (Volk), datum (Datum und Uhrzeit), art (Art der Arbeit)
 *   - honigernten: volk (Volk), honigsorte (Honigsorte), menge_kg (Menge in kg), erntedatum (Erntedatum)
 *   - honigverkaeufe: verkaufsdatum (Verkaufsdatum), anzahl (Anzahl), preis_gesamt (Gesamtpreis in Euro)
 */
import { t, tx } from '@/i18n';
import { labelOf, type EntityKey } from './rules';

/** The writable fields of each entity — the keys a message may address (generated). */
export interface MessageFields {
  "standorte": "strasse" | "hausnummer" | "plz" | "ort" | "koordinaten" | "kontakt_vorname" | "kontakt_nachname" | "kontakt_telefon" | "notizen" | "bezeichnung";
  "bienenvoelker": "volksname" | "standort" | "rasse" | "beutentyp" | "status" | "einrichtungsdatum" | "koenigin_baujahr" | "koenigin_farbe" | "koenigin_herkunft" | "bemerkungen";
  "stockarbeiten": "volk" | "datum" | "art" | "volksstaerke" | "sanftmut" | "brutbild" | "weiselrichtig" | "varroabefall" | "mittel" | "menge" | "bemerkungen";
  "honigernten": "volk" | "honigsorte" | "menge_kg" | "wassergehalt" | "anzahl_glaeser" | "charge" | "bemerkungen" | "erntedatum";
  "honigverkaeufe": "verkaufsdatum" | "ernte" | "kaeufer_vorname" | "kaeufer_nachname" | "gebindegroesse" | "anzahl" | "menge_kg" | "preis_gesamt" | "bezahlt" | "bemerkungen";
}
export type MessageFieldKey<E extends EntityKey> = E extends keyof MessageFields ? MessageFields[E] : never;

export const REQUIRED_MESSAGES: { [E in EntityKey]?: Partial<Record<MessageFieldKey<E>, string>> } = {
  // <custom:messages>
  standorte: { bezeichnung: "Bitte eine Bezeichnung für den Standort eingeben." },
  bienenvoelker: { volksname: "Bitte die Volksnummer oder den Namen eingeben.", standort: "Bitte einen Standort auswählen.", status: "Bitte den Status des Volks wählen." },
  stockarbeiten: { volk: "Bitte ein Bienenvolk auswählen.", datum: "Bitte Datum und Uhrzeit wählen.", art: "Bitte mindestens eine Art der Arbeit wählen." },
  honigernten: { volk: "Bitte ein Bienenvolk auswählen.", honigsorte: "Bitte die Honigsorte wählen.", menge_kg: "Bitte die Erntemenge in kg eingeben.", erntedatum: "Bitte das Erntedatum wählen." },
  honigverkaeufe: { verkaufsdatum: "Bitte das Verkaufsdatum wählen.", anzahl: "Bitte die Anzahl eingeben.", preis_gesamt: "Bitte den Gesamtpreis eingeben." },
  // </custom:messages>
};

/** The sentence shown when `key` of `entity` is required and empty — the
 *  agent's own text (translated at runtime like every page string), else the
 *  label sentence. Call it while rendering, not at module scope. */
export function requiredMessage(entity: EntityKey, key: string): string {
  const own = (REQUIRED_MESSAGES as Record<string, Record<string, string | undefined> | undefined>)[entity]?.[key];
  if (own && own.trim()) return tx(own);
  return t('v_required', { label: labelOf(entity, key) });
}

/** True when the agent wrote a sentence for the field. */
export function hasOwnMessage(entity: EntityKey, key: string): boolean {
  const own = (REQUIRED_MESSAGES as Record<string, Record<string, string | undefined> | undefined>)[entity]?.[key];
  return Boolean(own && own.trim());
}
