import type { EventoDiGioco, VoceClassifica } from "@herithunt/shared";

export interface VoceClassificaConBadge extends VoceClassifica {
  badge: string[];
}

export interface IPortaRegistroEventi {
  aggiungiSeAssente(evento: EventoDiGioco): Promise<boolean>;
  getEventi(idItinerario: string): Promise<EventoDiGioco[]>;
}

export interface IPortaProiezioneClassifica {
  getClassifica(idItinerario: string): Promise<VoceClassificaConBadge[]>;
  sostituisciClassifica(
    idItinerario: string,
    voci: VoceClassificaConBadge[]
  ): Promise<void>;
}