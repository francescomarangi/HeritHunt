import type { EventoDiGioco } from "@herithunt/shared";
import type {
  IPortaProiezioneClassifica,
  IPortaRegistroEventi,
  VoceClassificaConBadge,
} from "./porte.js";

export class AdattatoreRegistroInMemoria implements IPortaRegistroEventi {
  private readonly eventi: EventoDiGioco[] = [];
  private readonly idsElaborati = new Set<string>();

  async aggiungiSeAssente(evento: EventoDiGioco): Promise<boolean> {
    const chiave = evento.id.toLowerCase();
    if (this.idsElaborati.has(chiave)) {
      return false;
    }
    this.idsElaborati.add(chiave);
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
  private readonly classifiche = new Map<string, VoceClassificaConBadge[]>();

  async getClassifica(idItinerario: string): Promise<VoceClassificaConBadge[]> {
    const voci = this.classifiche.get(idItinerario) ?? [];
    return voci.map((v) => ({ ...v, badge: [...v.badge] }));
  }

  async sostituisciClassifica(
    idItinerario: string,
    voci: VoceClassificaConBadge[]
  ): Promise<void> {
    const ordinate = [...voci]
      .map((v) => ({ ...v, badge: [...v.badge] }))
      .sort(
        (a, b) =>
          b.punti - a.punti || a.idSquadra.localeCompare(b.idSquadra)
      );
    this.classifiche.set(idItinerario, ordinate);
  }
}