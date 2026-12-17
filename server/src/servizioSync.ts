import type {
  EventoDiGioco,
  RegoleDiGioco,
  VoceClassifica,
} from "@herithunt/shared";
import type {
  IPortaProiezioneClassifica,
  IPortaRegistroEventi,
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
}

type EsitoValidazione =
  | { ok: true; evento: EventoDiGioco }
  | { ok: false; id: string; motivo: string };

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isStringaValida(val: unknown): val is string {
  return typeof val === "string" && val.trim().length > 0;
}

function isUuidValido(val: unknown): val is string {
  return typeof val === "string" && UUID_REGEX.test(val);
}

function validaEvento(val: unknown): EsitoValidazione {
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
  if (typeof o.timestamp !== "number" || !Number.isFinite(o.timestamp)) {
    return { ok: false, id, motivo: "timestamp non valido" };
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

export function calcolaClassificaDaEventi(
  eventi: EventoDiGioco[],
  idItinerario: string,
  regole: RegoleDiGioco
): VoceClassifica[] {
  const ordinati = eventi
    .filter((e) => e.idItinerario === idItinerario)
    .sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id));

  const puntiPerSquadra = new Map<string, number>();
  const poiRisposti = new Set<string>();

  for (const evento of ordinati) {
    if (!puntiPerSquadra.has(evento.idSquadra)) {
      puntiPerSquadra.set(evento.idSquadra, 0);
    }
    if (evento.tipo !== "RISPOSTA_QUIZ") {
      continue;
    }

    const chiave = JSON.stringify([evento.idSquadra, evento.idPoi]);
    if (poiRisposti.has(chiave)) {
      continue;
    }
    poiRisposti.add(chiave);

    const punti = regole.calcolaPunteggio(evento);
    puntiPerSquadra.set(
      evento.idSquadra,
      (puntiPerSquadra.get(evento.idSquadra) ?? 0) + punti
    );
  }

  return Array.from(puntiPerSquadra.entries(), ([idSquadra, punti]) => ({
    idSquadra,
    idItinerario,
    punti,
  }));
}

export class ServizioSync {
  constructor(
    private readonly registro: IPortaRegistroEventi,
    private readonly proiezione: IPortaProiezioneClassifica,
    private readonly regole: RegoleDiGioco
  ) {}

  async sincronizza(eventiGrezzi: unknown[]): Promise<RisultatoSync> {
    const confermati: string[] = [];
    const duplicati: string[] = [];
    const rifiutati: EventoRifiutato[] = [];
    const itinerariAggiornati = new Set<string>();

    for (const grezzo of eventiGrezzi) {
      const esito = validaEvento(grezzo);
      if (!esito.ok) {
        rifiutati.push({ id: esito.id, motivo: esito.motivo });
        continue;
      }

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

    return {
      totaleRicevuti: eventiGrezzi.length,
      confermati,
      duplicati,
      rifiutati,
    };
  }

  async ricostruisciClassifica(
    idItinerario: string
  ): Promise<VoceClassifica[]> {
    const eventi = await this.registro.getEventi(idItinerario);
    const voci = calcolaClassificaDaEventi(eventi, idItinerario, this.regole);
    await this.proiezione.sostituisciClassifica(idItinerario, voci);
    return this.proiezione.getClassifica(idItinerario);
  }

  async getClassifica(idItinerario: string): Promise<VoceClassifica[]> {
    return this.proiezione.getClassifica(idItinerario);
  }
}