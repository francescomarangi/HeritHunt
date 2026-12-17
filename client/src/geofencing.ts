import type {
  Coordinate,
  IObservable,
  PuntoDiInteresse,
} from "@herithunt/shared";

export interface PosizioneGPS extends Coordinate {
  accuratezzaMetri: number;
  timestamp: number;
}

export interface IStrategiaLetturaGPS {
  readonly nome: "ESPLORAZIONE" | "AVVICINAMENTO" | "SIMULAZIONE";
  leggiPosizione(): Promise<PosizioneGPS>;
}

export class StrategiaEsplorazione implements IStrategiaLetturaGPS {
  readonly nome = "ESPLORAZIONE" as const;

  constructor(private readonly intervalloCampionamentoMs: number = 10000) {}

  get intervalloMs(): number {
    return this.intervalloCampionamentoMs;
  }

  leggiPosizione(): Promise<PosizioneGPS> {
    return new Promise((resolve, reject) => {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        reject(new Error("Geolocation API non disponibile."));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuratezzaMetri: pos.coords.accuracy,
            timestamp: pos.timestamp,
          }),
        (err) => reject(err),
        {
          enableHighAccuracy: false,
          maximumAge: this.intervalloCampionamentoMs,
          timeout: 10000,
        }
      );
    });
  }
}

export class StrategiaAvvicinamento implements IStrategiaLetturaGPS {
  readonly nome = "AVVICINAMENTO" as const;

  constructor(public readonly confermeConsecutive: number = 3) {}

  leggiPosizione(): Promise<PosizioneGPS> {
    return new Promise((resolve, reject) => {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        reject(new Error("Geolocation API non disponibile."));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuratezzaMetri: pos.coords.accuracy,
            timestamp: pos.timestamp,
          }),
        (err) => reject(err),
        {
          enableHighAccuracy: true,
          maximumAge: 0,
          timeout: 10000,
        }
      );
    });
  }
}

export class StrategiaSimulazione implements IStrategiaLetturaGPS {
  readonly nome = "SIMULAZIONE" as const;
  private indice = 0;
  private posizioneCorrente: PosizioneGPS;

  constructor(
    posizioneIniziale: PosizioneGPS,
    private readonly tracce: PosizioneGPS[] = [],
    public readonly fileTracce: string = ""
  ) {
    this.posizioneCorrente = posizioneIniziale;
  }

  impostaPosizione(
    lat: number,
    lng: number,
    accuratezzaMetri: number = 10
  ): void {
    this.posizioneCorrente = {
      lat,
      lng,
      accuratezzaMetri,
      timestamp: Date.now(),
    };
  }

  leggiPosizione(): Promise<PosizioneGPS> {
    if (this.tracce.length > 0) {
      const punto = this.tracce[Math.min(this.indice, this.tracce.length - 1)];
      this.indice += 1;
      return Promise.resolve({
        ...punto,
        timestamp: punto.timestamp || Date.now(),
      });
    }
    return Promise.resolve({
      ...this.posizioneCorrente,
      timestamp: Date.now(),
    });
  }
}

export function calcolaDistanzaMetri(a: Coordinate, b: Coordinate): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export interface EsitoRilevazione {
  posizione: PosizioneGPS;
  poiPiuVicinoId: string | null;
  distanzaMinimaMetri: number;
  poiInGeofenceId: string | null;
  conferme: number;
  confermeRichieste: number;
  sbloccatoPoiId: string | null;
  segnaleImpreciso: boolean;
}

export class MotoreGeofencing {
  private strategia: IStrategiaLetturaGPS;
  private readonly confermePerPoi = new Map<string, number>();
  private readonly poiSbloccati = new Set<string>();
  private readonly sogliaAccuratezzaMetri = 20;
  private readonly confermeDefault = 3;

  constructor(
    private readonly puntiDiInteresse: PuntoDiInteresse[],
    private readonly busEventi: IObservable,
    strategiaIniziale: IStrategiaLetturaGPS
  ) {
    this.strategia = strategiaIniziale;
  }

  get strategiaCorrente(): IStrategiaLetturaGPS {
    return this.strategia;
  }

  setStrategia(strategia: IStrategiaLetturaGPS): void {
    this.strategia = strategia;
  }

  resetPoi(idPoi?: string): void {
    if (idPoi) {
      this.confermePerPoi.delete(idPoi);
      this.poiSbloccati.delete(idPoi);
    } else {
      this.confermePerPoi.clear();
      this.poiSbloccati.clear();
    }
  }

  async rilevaPosizione(): Promise<EsitoRilevazione> {
    const posizione = await this.strategia.leggiPosizione();

    let poiPiuVicino: PuntoDiInteresse | null = null;
    let distanzaMinima = Infinity;
    let poiInGeofence: PuntoDiInteresse | null = null;
    let distanzaInGeofence = Infinity;

    for (const poi of this.puntiDiInteresse) {
      const dist = calcolaDistanzaMetri(posizione, poi.coordinate);
      if (dist < distanzaMinima) {
        distanzaMinima = dist;
        poiPiuVicino = poi;
      }
      if (dist <= poi.raggioMetri && dist < distanzaInGeofence) {
        distanzaInGeofence = dist;
        poiInGeofence = poi;
      }
    }

    const confermeRichieste =
      this.strategia instanceof StrategiaAvvicinamento
        ? this.strategia.confermeConsecutive
        : this.confermeDefault;

    const segnaleImpreciso =
      posizione.accuratezzaMetri > this.sogliaAccuratezzaMetri;

    let conferme = 0;
    let sbloccatoPoiId: string | null = null;

    for (const poi of this.puntiDiInteresse) {
      if (poiInGeofence && poi.id === poiInGeofence.id) {
        if (!this.poiSbloccati.has(poi.id)) {
          conferme = (this.confermePerPoi.get(poi.id) ?? 0) + 1;
          this.confermePerPoi.set(poi.id, conferme);

          // Richiede confermeConsecutive letture nella geofence (default 3),
          // cosi' una singola lettura errata o imprecisa (> 20 m) non sblocca il PoI.
          if (conferme >= confermeRichieste) {
            this.poiSbloccati.add(poi.id);
            sbloccatoPoiId = poi.id;
            this.busEventi.publish({
              tipo: "POI_RAGGIUNTO",
              idPoi: poi.id,
              idItinerario: poi.idItinerario,
              timestamp: posizione.timestamp,
            });
          }
        } else {
          conferme = confermeRichieste;
        }
      } else {
        this.confermePerPoi.set(poi.id, 0);
      }
    }

    return {
      posizione,
      poiPiuVicinoId: poiPiuVicino?.id ?? null,
      distanzaMinimaMetri: Number.isFinite(distanzaMinima) ? distanzaMinima : 0,
      poiInGeofenceId: poiInGeofence?.id ?? null,
      conferme,
      confermeRichieste,
      sbloccatoPoiId,
      segnaleImpreciso,
    };
  }
}