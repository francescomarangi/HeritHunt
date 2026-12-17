import type { EventoDiGioco, PuntoDiInteresse } from "./modelli.js";

export class RegoleDiGioco {
  private readonly poiMap: Map<string, PuntoDiInteresse>;

  constructor(puntiDiInteresse: PuntoDiInteresse[]) {
    this.poiMap = new Map(puntiDiInteresse.map((p) => [p.id, p]));
  }

  verificaRisposta(evento: EventoDiGioco): boolean {
    if (evento.tipo !== "RISPOSTA_QUIZ" || !evento.risposta) {
      return false;
    }
    const poi = this.poiMap.get(evento.idPoi);
    if (!poi) {
      return false;
    }
    return evento.risposta.trim() === poi.quiz.rispostaCorretta.trim();
  }

  calcolaPunteggio(evento: EventoDiGioco): number {
    if (!this.verificaRisposta(evento)) {
      return 0;
    }
    const poi = this.poiMap.get(evento.idPoi);
    return poi ? poi.quiz.punti : 0;
  }
}