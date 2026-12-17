export type TipoEventoBus =
  | "POI_RAGGIUNTO"
  | "MISSIONE_COMPLETATA"
  | "RISPOSTA_QUIZ";

export interface EventoBus {
  tipo: TipoEventoBus;
  idPoi: string;
  idItinerario: string;
  timestamp: number;
  risposta?: string;
}

export interface IObserver {
  notify(evento: EventoBus): void;
}

export interface IObservable {
  addObserver(observer: IObserver): void;
  removeObserver(observer: IObserver): void;
  publish(evento: EventoBus): void;
}

export class BusEventi implements IObservable {
  private observers: IObserver[] = [];

  constructor(private readonly onErrore?: (err: unknown) => void) {}

  addObserver(observer: IObserver): void {
    if (!this.observers.includes(observer)) {
      this.observers.push(observer);
    }
  }

  removeObserver(observer: IObserver): void {
    this.observers = this.observers.filter((o) => o !== observer);
  }

  publish(evento: EventoBus): void {
    this.notifyAll(evento);
  }

  protected notifyAll(evento: EventoBus): void {
    for (const observer of [...this.observers]) {
      try {
        observer.notify(evento);
      } catch (err) {
        this.onErrore?.(err);
      }
    }
  }
}