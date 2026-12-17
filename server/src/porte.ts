import type { EventoDiGioco, VoceClassifica } from "@herithunt/shared";

export interface IPortaRegistroEventi {
  aggiungiSeAssente(evento: EventoDiGioco): Promise<boolean>;
  getEventi(idItinerario: string): Promise<EventoDiGioco[]>;
}

export interface IPortaProiezioneClassifica {
  getClassifica(idItinerario: string): Promise<VoceClassifica[]>;
  sostituisciClassifica(
    idItinerario: string,
    voci: VoceClassifica[]
  ): Promise<void>;
}