export interface Coordinate {
  lat: number;
  lng: number;
}

export interface Quiz {
  domanda: string;
  opzioni: string[];
  rispostaCorretta: string;
  punti: number;
}

export interface PuntoDiInteresse {
  id: string;
  idItinerario: string;
  nome: string;
  coordinate: Coordinate;
  raggioMetri: number; // >= 20 m
  storia: string;
  quiz: Quiz;
}

export type TipoEvento = "POI_RAGGIUNTO" | "RISPOSTA_QUIZ";

export interface EventoDiGioco {
  id: string; // UUID creato sul client
  tipo: TipoEvento;
  idGiocatore: string;
  idSquadra: string;
  idItinerario: string;
  idPoi: string;
  timestamp: number; // ms del dispositivo
  risposta?: string;
}

export interface VoceClassifica {
  idSquadra: string;
  idItinerario: string;
  punti: number;
}