import type { PuntoDiInteresse } from "./modelli.js";

export type NomeStatoMissione =
  | "BLOCCATA"
  | "DISPONIBILE"
  | "IN_CORSO"
  | "COMPLETATA"
  | "SINCRONIZZATA";

export interface IStatoMissione {
  readonly nome: NomeStatoMissione;
  gestisciIngressoGeofence(missione: Missione): void;
  avvia(missione: Missione): void;
  inviaRisposta(missione: Missione): void;
  completaSync(missione: Missione): void;
}

export class StatoBloccata implements IStatoMissione {
  readonly nome: NomeStatoMissione = "BLOCCATA";

  gestisciIngressoGeofence(missione: Missione): void {
    missione.setStato(new StatoDisponibile());
  }

  avvia(): void {}
  inviaRisposta(): void {}
  completaSync(): void {}
}

export class StatoDisponibile implements IStatoMissione {
  readonly nome: NomeStatoMissione = "DISPONIBILE";

  gestisciIngressoGeofence(): void {}

  avvia(missione: Missione): void {
    missione.setStato(new StatoInCorso());
  }

  inviaRisposta(): void {}
  completaSync(): void {}
}

export class StatoInCorso implements IStatoMissione {
  readonly nome: NomeStatoMissione = "IN_CORSO";

  gestisciIngressoGeofence(): void {}
  avvia(): void {}

  inviaRisposta(missione: Missione): void {
    missione.setStato(new StatoCompletata());
  }

  completaSync(): void {}
}

export class StatoCompletata implements IStatoMissione {
  readonly nome: NomeStatoMissione = "COMPLETATA";

  gestisciIngressoGeofence(): void {}
  avvia(): void {}
  inviaRisposta(): void {}

  completaSync(missione: Missione): void {
    missione.setStato(new StatoSincronizzata());
  }
}

export class StatoSincronizzata implements IStatoMissione {
  readonly nome: NomeStatoMissione = "SINCRONIZZATA";

  gestisciIngressoGeofence(): void {}
  avvia(): void {}
  inviaRisposta(): void {}
  completaSync(): void {}
}

export class Missione {
  private statoCorrente: IStatoMissione;

  constructor(
    public readonly poi: PuntoDiInteresse,
    statoIniziale: IStatoMissione = new StatoBloccata()
  ) {
    this.statoCorrente = statoIniziale;
  }

  get stato(): NomeStatoMissione {
    return this.statoCorrente.nome;
  }

  setStato(nuovoStato: IStatoMissione): void {
    this.statoCorrente = nuovoStato;
  }

  entraInGeofence(): void {
    this.statoCorrente.gestisciIngressoGeofence(this);
  }

  avviaQuiz(): void {
    this.statoCorrente.avvia(this);
  }

  inviaRisposta(): void {
    this.statoCorrente.inviaRisposta(this);
  }

  confermaSync(): void {
    this.statoCorrente.completaSync(this);
  }
}