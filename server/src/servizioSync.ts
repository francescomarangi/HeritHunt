import {
  ID_ITINERARIO_DEMO,
  type EventoDiGioco,
  type RegoleDiGioco,
} from "@herithunt/shared";
import type {
  IPortaProiezioneClassifica,
  IPortaRegistroEventi,
  VoceClassificaConBadge,
} from "./porte.js";

export interface EventoRifiutato {
  id: string;
  motivo: string;
}

export interface RisultatoSync {
  totaleRicevuti: number;
  confermati: string[];
  duplicati: string[];
  rifiutati: EventoRifiutato[];
  idItinerario: string;
  classifica: VoceClassificaConBadge[];
  classifiche: Record<string, VoceClassificaConBadge[]>;
}

type EsitoValidazione =
  | { ok: true; evento: EventoDiGioco }
  | { ok: false; id: string; motivo: string };

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOLLERANZA_FUTURO_MS = 5 * 60 * 1000;
const MAX_ETA_EVENTO_MS = 30 * 24 * 60 * 60 * 1000;

function isStringaValida(val: unknown): val is string {
  return typeof val === "string" && val.trim().length > 0;
}

function isUuidValido(val: unknown): val is string {
  return typeof val === "string" && UUID_REGEX.test(val);
}

function validaEvento(val: unknown, adessoMs: number): EsitoValidazione {
  if (typeof val !== "object" || val === null) {
    return { ok: false, id: "", motivo: "Formato evento non valido" };
  }
  const o = val as Record<string, unknown>;
  const id = typeof o.id === "string" ? o.id : "";

  if (!isUuidValido(o.id)) {
    return { ok: false, id, motivo: "id non è un UUID valido" };
  }
  if (o.tipo !== "POI_RAGGIUNTO" && o.tipo !== "RISPOSTA_QUIZ") {
    return { ok: false, id, motivo: "tipo non supportato" };
  }
  if (
    !isStringaValida(o.idGiocatore) ||
    !isStringaValida(o.idSquadra) ||
    !isStringaValida(o.idItinerario) ||
    !isStringaValida(o.idPoi)
  ) {
    return { ok: false, id, motivo: "campi identificativi mancanti o vuoti" };
  }
  if (
    typeof o.timestamp !== "number" ||
    !Number.isFinite(o.timestamp) ||
    !Number.isInteger(o.timestamp) ||
    o.timestamp <= 0
  ) {
    return { ok: false, id, motivo: "timestamp non valido" };
  }
  if (o.timestamp > adessoMs + TOLLERANZA_FUTURO_MS) {
    return { ok: false, id, motivo: "timestamp nel futuro" };
  }
  if (o.timestamp < adessoMs - MAX_ETA_EVENTO_MS) {
    return { ok: false, id, motivo: "timestamp troppo vecchio o incoerente" };
  }
  if (o.risposta !== undefined && typeof o.risposta !== "string") {
    return { ok: false, id, motivo: "risposta non valida" };
  }

  return {
    ok: true,
    evento: {
      id: o.id,
      tipo: o.tipo,
      idGiocatore: o.idGiocatore,
      idSquadra: o.idSquadra,
      idItinerario: o.idItinerario,
      idPoi: o.idPoi,
      timestamp: o.timestamp,
      ...(o.risposta !== undefined ? { risposta: o.risposta } : {}),
    },
  };
}

function calcolaBadge(
  numPoiRaggiunti: number,
  numPoiCorretti: number
): string[] {
  const badge: string[] = [];
  if (numPoiRaggiunti >= 1) badge.push("PRIMO_POI");
  if (numPoiCorretti >= 1) badge.push("PRIMA_RISPOSTA_CORRETTA");
  if (numPoiCorretti >= 3) badge.push("TRIS_CORRETTE");
  return badge;
}

export function calcolaClassificaDaEventi(
  eventi: EventoDiGioco[],
  idItinerario: string,
  regole: RegoleDiGioco
): VoceClassificaConBadge[] {
  const ordinati = eventi
    .filter((e) => e.idItinerario === idItinerario)
    .sort((a, b) => {
      if (a.timestamp !== b.timestamp) return a.timestamp - b.timestamp;
      if (a.tipo !== b.tipo) return a.tipo === "POI_RAGGIUNTO" ? -1 : 1;
      return a.id.localeCompare(b.id);
    });

  const statiSquadre = new Map<
    string,
    { punti: number; poiRaggiunti: Set<string>; poiCorretti: Set<string> }
  >();

  for (const evento of ordinati) {
    let stato = statiSquadre.get(evento.idSquadra);
    if (!stato) {
      stato = { punti: 0, poiRaggiunti: new Set(), poiCorretti: new Set() };
      statiSquadre.set(evento.idSquadra, stato);
    }

    if (evento.tipo === "POI_RAGGIUNTO") {
      stato.poiRaggiunti.add(evento.idPoi);
      continue;
    }

    if (!stato.poiRaggiunti.has(evento.idPoi)) {
      continue;
    }
    if (stato.poiCorretti.has(evento.idPoi)) {
      continue;
    }

    const punti = regole.calcolaPunteggio(evento);
    if (punti > 0) {
      stato.poiCorretti.add(evento.idPoi);
      stato.punti += punti;
    }
  }

  return Array.from(statiSquadre.entries(), ([idSquadra, stato]) => ({
    idSquadra,
    idItinerario,
    punti: stato.punti,
    badge: calcolaBadge(stato.poiRaggiunti.size, stato.poiCorretti.size),
  })).sort(
    (a, b) => b.punti - a.punti || a.idSquadra.localeCompare(b.idSquadra)
  );
}

export class ServizioSync {
  constructor(
    private readonly registro: IPortaRegistroEventi,
    private readonly proiezione: IPortaProiezioneClassifica,
    private readonly regole: RegoleDiGioco
  ) {}

  async sincronizza(
    eventiGrezzi: unknown[],
    adessoMs = Date.now(),
    idItinerarioDefault = ID_ITINERARIO_DEMO
  ): Promise<RisultatoSync> {
    const confermati: string[] = [];
    const duplicati: string[] = [];
    const rifiutati: EventoRifiutato[] = [];
    const itinerariAggiornati = new Set<string>();
    const itinerariCoinvolti = new Set<string>();

    for (const grezzo of eventiGrezzi) {
      const esito = validaEvento(grezzo, adessoMs);
      if (!esito.ok) {
        rifiutati.push({ id: esito.id, motivo: esito.motivo });
        continue;
      }

      itinerariCoinvolti.add(esito.evento.idItinerario);
      const inserito = await this.registro.aggiungiSeAssente(esito.evento);
      if (inserito) {
        confermati.push(esito.evento.id);
        itinerariAggiornati.add(esito.evento.idItinerario);
      } else {
        duplicati.push(esito.evento.id);
      }
    }

    for (const idItinerario of itinerariAggiornati) {
      await this.ricostruisciClassifica(idItinerario);
    }

    const classifiche: Record<string, VoceClassificaConBadge[]> = {};
    const itinerariDaRestituire =
      itinerariCoinvolti.size > 0
        ? [...itinerariCoinvolti]
        : [idItinerarioDefault];

    for (const idItinerario of itinerariDaRestituire) {
      classifiche[idItinerario] =
        await this.proiezione.getClassifica(idItinerario);
    }

    const idItinerario = itinerariDaRestituire[0] ?? idItinerarioDefault;

    return {
      totaleRicevuti: eventiGrezzi.length,
      confermati,
      duplicati,
      rifiutati,
      idItinerario,
      classifica: classifiche[idItinerario] ?? [],
      classifiche,
    };
  }

  async ricostruisciClassifica(
    idItinerario: string
  ): Promise<VoceClassificaConBadge[]> {
    const eventi = await this.registro.getEventi(idItinerario);
    const voci = calcolaClassificaDaEventi(eventi, idItinerario, this.regole);
    await this.proiezione.sostituisciClassifica(idItinerario, voci);
    return this.proiezione.getClassifica(idItinerario);
  }

  async getClassifica(idItinerario: string): Promise<VoceClassificaConBadge[]> {
    return this.proiezione.getClassifica(idItinerario);
  }
}