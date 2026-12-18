import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { EventoDiGioco } from "@herithunt/shared";
import type {
  IPortaProiezioneClassifica,
  IPortaRegistroEventi,
  VoceClassificaConBadge,
} from "./porte.js";

function isEnoent(err: unknown): boolean {
  return (err as NodeJS.ErrnoException | null)?.code === "ENOENT";
}

function copiaVoce(v: VoceClassificaConBadge): VoceClassificaConBadge {
  return {
    ...v,
    badge: Array.isArray(v.badge) ? [...v.badge] : [],
  };
}

export class AdattatoreRegistroFile implements IPortaRegistroEventi {
  private eventi: EventoDiGioco[] = [];
  private idsElaborati = new Set<string>();
  private caricato = false;
  private coda: Promise<unknown> = Promise.resolve();

  constructor(private readonly percorsoFile: string) {}

  private inCoda<T>(fn: () => Promise<T>): Promise<T> {
    const esecuzione = this.coda.then(fn, fn);
    this.coda = esecuzione.catch(() => undefined);
    return esecuzione;
  }

  private async assicuraCaricamento(): Promise<void> {
    if (this.caricato) return;
    try {
      const raw = await readFile(this.percorsoFile, "utf8");
      const parsed = JSON.parse(raw) as EventoDiGioco[];
      if (Array.isArray(parsed)) {
        this.eventi = parsed;
        this.idsElaborati = new Set(parsed.map((e) => e.id.toLowerCase()));
      }
    } catch (err) {
      if (!isEnoent(err)) throw err;
    }
    this.caricato = true;
  }

  private async salva(): Promise<void> {
    await mkdir(dirname(this.percorsoFile), { recursive: true });
    await writeFile(
      this.percorsoFile,
      JSON.stringify(this.eventi, null, 2),
      "utf8"
    );
  }

  aggiungiSeAssente(evento: EventoDiGioco): Promise<boolean> {
    return this.inCoda(async () => {
      await this.assicuraCaricamento();
      const chiave = evento.id.toLowerCase();
      if (this.idsElaborati.has(chiave)) {
        return false;
      }
      this.idsElaborati.add(chiave);
      this.eventi.push({ ...evento });
      await this.salva();
      return true;
    });
  }

  getEventi(idItinerario: string): Promise<EventoDiGioco[]> {
    return this.inCoda(async () => {
      await this.assicuraCaricamento();
      return this.eventi
        .filter((e) => e.idItinerario === idItinerario)
        .map((e) => ({ ...e }));
    });
  }
}

export class AdattatoreClassificaFile implements IPortaProiezioneClassifica {
  private classifiche = new Map<string, VoceClassificaConBadge[]>();
  private caricato = false;
  private coda: Promise<unknown> = Promise.resolve();

  constructor(private readonly percorsoFile: string) {}

  private inCoda<T>(fn: () => Promise<T>): Promise<T> {
    const esecuzione = this.coda.then(fn, fn);
    this.coda = esecuzione.catch(() => undefined);
    return esecuzione;
  }

  private async assicuraCaricamento(): Promise<void> {
    if (this.caricato) return;
    try {
      const raw = await readFile(this.percorsoFile, "utf8");
      const parsed = JSON.parse(raw) as Record<
        string,
        VoceClassificaConBadge[]
      >;
      this.classifiche = new Map(
        Object.entries(parsed).map(([k, v]) => [
          k,
          Array.isArray(v) ? v.map(copiaVoce) : [],
        ])
      );
    } catch (err) {
      if (!isEnoent(err)) throw err;
    }
    this.caricato = true;
  }

  private async salva(): Promise<void> {
    await mkdir(dirname(this.percorsoFile), { recursive: true });
    const oggetto = Object.fromEntries(this.classifiche.entries());
    await writeFile(
      this.percorsoFile,
      JSON.stringify(oggetto, null, 2),
      "utf8"
    );
  }

  getClassifica(idItinerario: string): Promise<VoceClassificaConBadge[]> {
    return this.inCoda(async () => {
      await this.assicuraCaricamento();
      const voci = this.classifiche.get(idItinerario) ?? [];
      return voci.map(copiaVoce);
    });
  }

  sostituisciClassifica(
    idItinerario: string,
    voci: VoceClassificaConBadge[]
  ): Promise<void> {
    return this.inCoda(async () => {
      await this.assicuraCaricamento();
      const ordinate = [...voci]
        .map(copiaVoce)
        .sort(
          (a, b) =>
            b.punti - a.punti || a.idSquadra.localeCompare(b.idSquadra)
        );
      this.classifiche.set(idItinerario, ordinate);
      await this.salva();
    });
  }
}