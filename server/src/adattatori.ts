import type { EventoDiGioco, VoceClassifica } from "@herithunt/shared";
import type {
  IPortaProiezioneClassifica,
  IPortaRegistroEventi,
} from "./porte.js";

export class AdattatoreRegistroInMemoria implements IPortaRegistroEventi {
  private readonly eventi: EventoDiGioco[] = [];
  private readonly idsElaborati = new Set<string>();

  async aggiungiSeAssente(evento: EventoDiGioco): Promise<boolean> {
    if (this.idsElaborati.has(evento.id)) {
      return false;
    }
    this.idsElaborati.add(evento.id);
    this.eventi.push({ ...evento });
    return true;
  }

  async getEventi(idItinerario: string): Promise<EventoDiGioco[]> {
    return this.eventi
      .filter((e) => e.idItinerario === idItinerario)
      .map((e) => ({ ...e }));
  }
}

export class AdattatoreClassificaInMemoria implements IPortaProiezioneClassifica {
  private readonly classifiche = new Map<string, VoceClassifica[]>();

  async getClassifica(idItinerario: string): Promise<VoceClassifica[]> {
    const voci = this.classifiche.get(idItinerario) ?? [];
    return voci.map((v) => ({ ...v }));
  }

  async sostituisciClassifica(
    idItinerario: string,
    voci: VoceClassifica[]
  ): Promise<void> {
    const ordinate = [...voci]
      .map((v) => ({ ...v }))
      .sort(
        (a, b) =>
          b.punti - a.punti || a.idSquadra.localeCompare(b.idSquadra)
      );
    this.classifiche.set(idItinerario, ordinate);
  }
}