import Dexie, { type Table } from "dexie";
import {
  Missione,
  StatoBloccata,
  StatoCompletata,
  StatoDisponibile,
  StatoInCorso,
  StatoSincronizzata,
  type EventoDiGioco,
  type IStatoMissione,
  type NomeStatoMissione,
  type PuntoDiInteresse,
} from "@herithunt/shared";

export type StatoOutbox = "IN_ATTESA" | "CONFERMATO" | "RIFIUTATO";

export interface EventoOutbox {
  id: string;
  stato: StatoOutbox;
  timestamp: number;
  evento: EventoDiGioco;
}

export interface RispostaSalvata {
  idPoi: string;
  idItinerario: string;
  risposta: string;
  corretta: boolean;
  punti: number;
  timestamp: number;
}

interface RecordPoi {
  chiave: string;
  tipo: "POI";
  idItinerario: string;
  dati: PuntoDiInteresse;
}

interface RecordStatoMissione {
  chiave: string;
  tipo: "MISSIONE";
  idItinerario: string;
  dati: {
    idPoi: string;
    stato: NomeStatoMissione;
  };
}

interface RecordRisposta {
  chiave: string;
  tipo: "RISPOSTA";
  idItinerario: string;
  dati: RispostaSalvata;
}

type RecordDatiGioco = RecordPoi | RecordStatoMissione | RecordRisposta;

function creaStatoDaNome(nome: NomeStatoMissione): IStatoMissione {
  switch (nome) {
    case "BLOCCATA":
      return new StatoBloccata();
    case "DISPONIBILE":
      return new StatoDisponibile();
    case "IN_CORSO":
      return new StatoInCorso();
    case "COMPLETATA":
      return new StatoCompletata();
    case "SINCRONIZZATA":
      return new StatoSincronizzata();
  }
}

function chiavePoi(idItinerario: string, idPoi: string): string {
  return `poi:${idItinerario}:${idPoi}`;
}

function chiaveMissione(idItinerario: string, idPoi: string): string {
  return `missione:${idItinerario}:${idPoi}`;
}

function chiaveRisposta(idItinerario: string, idPoi: string): string {
  return `risposta:${idItinerario}:${idPoi}`;
}

export interface IRepositoryDati {
  // 5 operazioni del diagramma Repository (Figura 1.4)
  salvaRisposta(risposta: RispostaSalvata, evento: EventoDiGioco): Promise<void>;
  missioniDellItinerario(idItinerario: string): Promise<Missione[]>;
  getPuntiDiInteresse(idItinerario: string): Promise<PuntoDiInteresse[]>;
  getEventiOutbox(): Promise<EventoDiGioco[]>;
  segnaEventiSincronizzati(ids: string[]): Promise<void>;

  // Supporto a seed, persistenza stati missione e ispezione outbox
  salvaPuntiDiInteresse(pois: PuntoDiInteresse[]): Promise<void>;
  salvaStatoMissione(
    idItinerario: string,
    idPoi: string,
    stato: NomeStatoMissione,
    evento?: EventoDiGioco
  ): Promise<void>;
  getRisposte(idItinerario: string): Promise<RispostaSalvata[]>;
  getTuttiEventiOutbox(): Promise<EventoOutbox[]>;
}

class HeritHuntDatabase extends Dexie {
  storeDatiGioco!: Table<RecordDatiGioco, string>;
  storeOutbox!: Table<EventoOutbox, string>;

  constructor(nomeDb = "herithunt-db") {
    super(nomeDb);
    this.version(1).stores({
      storeDatiGioco: "chiave, tipo, idItinerario",
      storeOutbox: "id, stato, timestamp",
    });
  }
}

export class RepositoryIndexedDB implements IRepositoryDati {
  private readonly db: HeritHuntDatabase;

  constructor(nomeDb = "herithunt-db") {
    this.db = new HeritHuntDatabase(nomeDb);
  }

  async salvaPuntiDiInteresse(pois: PuntoDiInteresse[]): Promise<void> {
    await this.db.transaction("rw", this.db.storeDatiGioco, async () => {
      for (const poi of pois) {
        await this.db.storeDatiGioco.put({
          chiave: chiavePoi(poi.idItinerario, poi.id),
          tipo: "POI",
          idItinerario: poi.idItinerario,
          dati: poi,
        });
      }
    });
  }

  async salvaStatoMissione(
    idItinerario: string,
    idPoi: string,
    stato: NomeStatoMissione,
    evento?: EventoDiGioco
  ): Promise<void> {
    // Transactional Outbox: stato missione ed eventuale evento nella stessa transazione
    await this.db.transaction(
      "rw",
      this.db.storeDatiGioco,
      this.db.storeOutbox,
      async () => {
        await this.db.storeDatiGioco.put({
          chiave: chiaveMissione(idItinerario, idPoi),
          tipo: "MISSIONE",
          idItinerario,
          dati: { idPoi, stato },
        });
        if (evento) {
          await this.db.storeOutbox.put({
            id: evento.id,
            stato: "IN_ATTESA",
            timestamp: evento.timestamp,
            evento,
          });
        }
      }
    );
  }

  async salvaRisposta(
    risposta: RispostaSalvata,
    evento: EventoDiGioco
  ): Promise<void> {
    // Transactional Outbox: risposta, stato COMPLETATA ed evento in una sola transazione atomica
    await this.db.transaction(
      "rw",
      this.db.storeDatiGioco,
      this.db.storeOutbox,
      async () => {
        await this.db.storeDatiGioco.put({
          chiave: chiaveRisposta(risposta.idItinerario, risposta.idPoi),
          tipo: "RISPOSTA",
          idItinerario: risposta.idItinerario,
          dati: risposta,
        });
        await this.db.storeDatiGioco.put({
          chiave: chiaveMissione(risposta.idItinerario, risposta.idPoi),
          tipo: "MISSIONE",
          idItinerario: risposta.idItinerario,
          dati: { idPoi: risposta.idPoi, stato: "COMPLETATA" },
        });
        await this.db.storeOutbox.put({
          id: evento.id,
          stato: "IN_ATTESA",
          timestamp: evento.timestamp,
          evento,
        });
      }
    );
  }

  async getPuntiDiInteresse(idItinerario: string): Promise<PuntoDiInteresse[]> {
    const records = await this.db.storeDatiGioco
      .where("idItinerario")
      .equals(idItinerario)
      .toArray();
    return records
      .filter((r): r is RecordPoi => r.tipo === "POI")
      .map((r) => r.dati)
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  async missioniDellItinerario(idItinerario: string): Promise<Missione[]> {
    const records = await this.db.storeDatiGioco
      .where("idItinerario")
      .equals(idItinerario)
      .toArray();
    const pois = records
      .filter((r): r is RecordPoi => r.tipo === "POI")
      .map((r) => r.dati)
      .sort((a, b) => a.id.localeCompare(b.id));
    const stati = new Map<string, NomeStatoMissione>(
      records
        .filter((r): r is RecordStatoMissione => r.tipo === "MISSIONE")
        .map((r) => [r.dati.idPoi, r.dati.stato])
    );
    return pois.map(
      (poi) =>
        new Missione(poi, creaStatoDaNome(stati.get(poi.id) ?? "BLOCCATA"))
    );
  }

  async getRisposte(idItinerario: string): Promise<RispostaSalvata[]> {
    const records = await this.db.storeDatiGioco
      .where("idItinerario")
      .equals(idItinerario)
      .toArray();
    return records
      .filter((r): r is RecordRisposta => r.tipo === "RISPOSTA")
      .map((r) => r.dati);
  }

  async getEventiOutbox(): Promise<EventoDiGioco[]> {
    const pendenti = await this.db.storeOutbox
      .where("stato")
      .equals("IN_ATTESA")
      .toArray();
    return pendenti
      .sort((a, b) => a.timestamp - b.timestamp)
      .map((item) => item.evento);
  }

  async getTuttiEventiOutbox(): Promise<EventoOutbox[]> {
    const tutti = await this.db.storeOutbox.toArray();
    return tutti.sort((a, b) => a.timestamp - b.timestamp);
  }

  async segnaEventiSincronizzati(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.db.transaction("rw", this.db.storeOutbox, async () => {
      for (const id of ids) {
        const esistente = await this.db.storeOutbox.get(id);
        if (esistente) {
          await this.db.storeOutbox.put({
            ...esistente,
            stato: "CONFERMATO",
          });
        }
      }
    });
  }
}

export class RepositoryInMemoria implements IRepositoryDati {
  private readonly storeDati = new Map<string, RecordDatiGioco>();
  private readonly storeOutbox: EventoOutbox[] = [];

  async salvaPuntiDiInteresse(pois: PuntoDiInteresse[]): Promise<void> {
    for (const poi of pois) {
      this.storeDati.set(chiavePoi(poi.idItinerario, poi.id), {
        chiave: chiavePoi(poi.idItinerario, poi.id),
        tipo: "POI",
        idItinerario: poi.idItinerario,
        dati: poi,
      });
    }
  }

  async salvaStatoMissione(
    idItinerario: string,
    idPoi: string,
    stato: NomeStatoMissione,
    evento?: EventoDiGioco
  ): Promise<void> {
    this.storeDati.set(chiaveMissione(idItinerario, idPoi), {
      chiave: chiaveMissione(idItinerario, idPoi),
      tipo: "MISSIONE",
      idItinerario,
      dati: { idPoi, stato },
    });
    if (evento) {
      this.storeOutbox.push({
        id: evento.id,
        stato: "IN_ATTESA",
        timestamp: evento.timestamp,
        evento,
      });
    }
  }

  async salvaRisposta(
    risposta: RispostaSalvata,
    evento: EventoDiGioco
  ): Promise<void> {
    this.storeDati.set(chiaveRisposta(risposta.idItinerario, risposta.idPoi), {
      chiave: chiaveRisposta(risposta.idItinerario, risposta.idPoi),
      tipo: "RISPOSTA",
      idItinerario: risposta.idItinerario,
      dati: risposta,
    });
    this.storeDati.set(chiaveMissione(risposta.idItinerario, risposta.idPoi), {
      chiave: chiaveMissione(risposta.idItinerario, risposta.idPoi),
      tipo: "MISSIONE",
      idItinerario: risposta.idItinerario,
      dati: { idPoi: risposta.idPoi, stato: "COMPLETATA" },
    });
    this.storeOutbox.push({
      id: evento.id,
      stato: "IN_ATTESA",
      timestamp: evento.timestamp,
      evento,
    });
  }

  async getPuntiDiInteresse(idItinerario: string): Promise<PuntoDiInteresse[]> {
    return Array.from(this.storeDati.values())
      .filter(
        (r): r is RecordPoi => r.tipo === "POI" && r.idItinerario === idItinerario
      )
      .map((r) => r.dati)
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  async missioniDellItinerario(idItinerario: string): Promise<Missione[]> {
    const records = Array.from(this.storeDati.values()).filter(
      (r) => r.idItinerario === idItinerario
    );
    const pois = records
      .filter((r): r is RecordPoi => r.tipo === "POI")
      .map((r) => r.dati)
      .sort((a, b) => a.id.localeCompare(b.id));
    const stati = new Map<string, NomeStatoMissione>(
      records
        .filter((r): r is RecordStatoMissione => r.tipo === "MISSIONE")
        .map((r) => [r.dati.idPoi, r.dati.stato])
    );
    return pois.map(
      (poi) =>
        new Missione(poi, creaStatoDaNome(stati.get(poi.id) ?? "BLOCCATA"))
    );
  }

  async getRisposte(idItinerario: string): Promise<RispostaSalvata[]> {
    return Array.from(this.storeDati.values())
      .filter(
        (r): r is RecordRisposta =>
          r.tipo === "RISPOSTA" && r.idItinerario === idItinerario
      )
      .map((r) => r.dati);
  }

  async getEventiOutbox(): Promise<EventoDiGioco[]> {
    return this.storeOutbox
      .filter((item) => item.stato === "IN_ATTESA")
      .sort((a, b) => a.timestamp - b.timestamp)
      .map((item) => item.evento);
  }

  async getTuttiEventiOutbox(): Promise<EventoOutbox[]> {
    return [...this.storeOutbox].sort((a, b) => a.timestamp - b.timestamp);
  }

  async segnaEventiSincronizzati(ids: string[]): Promise<void> {
    const idSet = new Set(ids);
    for (let i = 0; i < this.storeOutbox.length; i++) {
      if (idSet.has(this.storeOutbox[i].id)) {
        this.storeOutbox[i] = { ...this.storeOutbox[i], stato: "CONFERMATO" };
      }
    }
  }
}