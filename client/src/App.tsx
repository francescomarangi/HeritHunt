import { useEffect, useMemo, useState, type MouseEvent } from "react";
import {
  BusEventi,
  ID_ITINERARIO_DEMO,
  Missione,
  NOME_APP,
  RegoleDiGioco,
  SEED_POI,
  type Coordinate,
  type EventoDiGioco,
  type IObserver,
  type NomeStatoMissione,
  type PuntoDiInteresse,
  type VoceClassifica,
} from "@herithunt/shared";
import {
  MotoreGeofencing,
  StrategiaAvvicinamento,
  StrategiaSimulazione,
  type EsitoRilevazione,
} from "./geofencing.js";
import {
  RepositoryIndexedDB,
  type EventoOutbox,
  type RispostaSalvata,
} from "./repository.js";

interface EsitoQuiz {
  risposta: string;
  corretta: boolean;
  punti: number;
}

interface PacchettoItinerario {
  versione: number;
  idItinerario: string;
  puntiDiInteresse: PuntoDiInteresse[];
}

const URL_PACCHETTO = "/contenuti/itinerario-demo.json";

const VIEW_W = 320;
const VIEW_H = 320;
const CENTER_LAT = 40.701;
const CENTER_LNG = 17.34;
const METRI_PER_LAT = 111320;
const METRI_PER_LNG = METRI_PER_LAT * Math.cos((CENTER_LAT * Math.PI) / 180);

function toSvgPoint(coord: Coordinate): { x: number; y: number } {
  const x = VIEW_W / 2 + (coord.lng - CENTER_LNG) * METRI_PER_LNG;
  const y = VIEW_H / 2 - (coord.lat - CENTER_LAT) * METRI_PER_LAT;
  return { x, y };
}

function fromSvgPoint(x: number, y: number): Coordinate {
  const lng = CENTER_LNG + (x - VIEW_W / 2) / METRI_PER_LNG;
  const lat = CENTER_LAT - (y - VIEW_H / 2) / METRI_PER_LAT;
  return { lat, lng };
}

const COLORE_STATO: Record<NomeStatoMissione, string> = {
  BLOCCATA: "#64748b",
  DISPONIBILE: "#d97706",
  IN_CORSO: "#2563eb",
  COMPLETATA: "#16a34a",
  SINCRONIZZATA: "#0f766e",
};

const ID_GIOCATORE = "giocatore-demo";
const SQUADRA_LOCALE = "Squadra Demo (tu)";

export function App() {
  const [pois, setPois] = useState<PuntoDiInteresse[]>(SEED_POI);
  const [missioni, setMissioni] = useState(
    () =>
      new Map(SEED_POI.map((p): [string, Missione] => [p.id, new Missione(p)]))
  );
  const [, setTick] = useState(0);
  const [caricamento, setCaricamento] = useState(true);
  const [erroreDb, setErroreDb] = useState<string | null>(null);
  const [outbox, setOutbox] = useState<EventoOutbox[]>([]);

  const [online, setOnline] = useState(() => navigator.onLine);
  const [versioneContenuto, setVersioneContenuto] = useState<number | null>(
    null
  );
  const [statoSw, setStatoSw] = useState("non attivo");

  const [poiSelezionatoId, setPoiSelezionatoId] = useState(SEED_POI[0].id);
  const [opzioneScelta, setOpzioneScelta] = useState("");
  const [esiti, setEsiti] = useState<Record<string, EsitoQuiz>>({});

  const [cursor, setCursor] = useState<Coordinate>({
    lat: CENTER_LAT,
    lng: CENTER_LNG,
  });
  const [accuratezzaSim, setAccuratezzaSim] = useState(10);
  const [modalita, setModalita] = useState<"SIMULAZIONE" | "GPS">("SIMULAZIONE");
  const [esitoGeo, setEsitoGeo] = useState<EsitoRilevazione | null>(null);
  const [erroreGeo, setErroreGeo] = useState<string | null>(null);

  const repository = useMemo(() => new RepositoryIndexedDB(), []);
  const regole = useMemo(() => new RegoleDiGioco(pois), [pois]);
  const busEventi = useMemo(() => new BusEventi(), []);
  const strategiaSim = useMemo(
    () =>
      new StrategiaSimulazione({
        lat: CENTER_LAT,
        lng: CENTER_LNG,
        accuratezzaMetri: 10,
        timestamp: Date.now(),
      }),
    []
  );
  const motore = useMemo(
    () => new MotoreGeofencing(pois, busEventi, strategiaSim),
    [pois, busEventi, strategiaSim]
  );

  // Stato rete e stato Service Worker
  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.getRegistration().then((reg) => {
        if (!reg) return;
        if (reg.waiting) {
          setStatoSw("nuova versione pronta (riapri l'app)");
        } else if (reg.active) {
          setStatoSw("attivo");
        }

        reg.addEventListener("updatefound", () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) {
              setStatoSw("nuova versione pronta (riapri l'app)");
            } else if (worker.state === "activated") {
              setStatoSw("attivo");
            }
          });
        });
      });
    }

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  // Caricamento iniziale: pacchetto culturale (SWR via SW) + IndexedDB
  useEffect(() => {
    let attivo = true;

    async function inizializza() {
      try {
        let poisDaSalvare: PuntoDiInteresse[] | null = null;
        let versione: number | null = null;

        try {
          const risposta = await fetch(URL_PACCHETTO);
          if (risposta.ok) {
            const json = (await risposta.json()) as Partial<PacchettoItinerario>;
            if (
              Array.isArray(json.puntiDiInteresse) &&
              json.puntiDiInteresse.length > 0
            ) {
              poisDaSalvare = json.puntiDiInteresse;
              versione =
                typeof json.versione === "number" ? json.versione : null;
            }
          }
        } catch {
          // Offline senza copia in cache: prosegue con IndexedDB o SEED_POI
        }

        if (poisDaSalvare) {
          await repository.salvaPuntiDiInteresse(poisDaSalvare);
        } else {
          const poisSalvati =
            await repository.getPuntiDiInteresse(ID_ITINERARIO_DEMO);
          if (poisSalvati.length === 0) {
            await repository.salvaPuntiDiInteresse(SEED_POI);
          }
        }

        const [poisAttuali, missioniSalvate, risposteSalvate, eventiSalvati] =
          await Promise.all([
            repository.getPuntiDiInteresse(ID_ITINERARIO_DEMO),
            repository.missioniDellItinerario(ID_ITINERARIO_DEMO),
            repository.getRisposte(ID_ITINERARIO_DEMO),
            repository.getTuttiEventiOutbox(),
          ]);

        if (!attivo) return;

        setPois(poisAttuali);
        setVersioneContenuto(versione);
        setMissioni(
          new Map(missioniSalvate.map((m): [string, Missione] => [m.poi.id, m]))
        );

        const mappaEsiti: Record<string, EsitoQuiz> = {};
        for (const r of risposteSalvate) {
          mappaEsiti[r.idPoi] = {
            risposta: r.risposta,
            corretta: r.corretta,
            punti: r.punti,
          };
        }
        setEsiti(mappaEsiti);
        setOutbox(eventiSalvati);
      } catch (err) {
        if (attivo) {
          setErroreDb(
            err instanceof Error
              ? err.message
              : "Impossibile accedere a IndexedDB."
          );
        }
      } finally {
        if (attivo) {
          setCaricamento(false);
        }
      }
    }

    void inizializza();
    return () => {
      attivo = false;
    };
  }, [repository]);

  // Observer su BusEventi (ruoli LogicaDiGioco + CodaEventi): commit atomico prima di aggiornare la UI
  useEffect(() => {
    const observer: IObserver = {
      notify(evento) {
        if (evento.tipo !== "POI_RAGGIUNTO") return;
        const missione = missioni.get(evento.idPoi);
        if (!missione || missione.stato !== "BLOCCATA") return;

        const eventoGioco: EventoDiGioco = {
          id: crypto.randomUUID(),
          tipo: "POI_RAGGIUNTO",
          idGiocatore: ID_GIOCATORE,
          idSquadra: SQUADRA_LOCALE,
          idItinerario: evento.idItinerario,
          idPoi: evento.idPoi,
          timestamp: evento.timestamp,
        };

        void (async () => {
          try {
            await repository.salvaStatoMissione(
              evento.idItinerario,
              evento.idPoi,
              "DISPONIBILE",
              eventoGioco
            );
            missione.entraInGeofence();
            const aggiornati = await repository.getTuttiEventiOutbox();
            setOutbox(aggiornati);
            setPoiSelezionatoId(evento.idPoi);
            setTick((t) => t + 1);
          } catch (err) {
            setErroreDb(
              err instanceof Error
                ? err.message
                : "Errore nel salvataggio dell'evento di sblocco."
            );
          }
        })();
      },
    };

    busEventi.addObserver(observer);
    return () => {
      busEventi.removeObserver(observer);
    };
  }, [busEventi, missioni, repository]);

  const poiAttivo = pois.find((p) => p.id === poiSelezionatoId) ?? pois[0];
  const missioneAttiva = missioni.get(poiAttivo.id);
  const statoAttivo: NomeStatoMissione = missioneAttiva?.stato ?? "BLOCCATA";
  const esitoAttivo = esiti[poiAttivo.id];
  const cursorSvg = toSvgPoint(cursor);

  const puntiLocali = Object.values(esiti).reduce((tot, e) => tot + e.punti, 0);
  const eventiInAttesa = outbox.filter((e) => e.stato === "IN_ATTESA").length;

  const classifica: VoceClassifica[] = [
    {
      idSquadra: SQUADRA_LOCALE,
      idItinerario: ID_ITINERARIO_DEMO,
      punti: puntiLocali,
    },
    {
      idSquadra: "Squadra Ospite (esempio)",
      idItinerario: ID_ITINERARIO_DEMO,
      punti: 100,
    },
  ].sort((a, b) => b.punti - a.punti);

  function selezionaPoi(id: string) {
    setPoiSelezionatoId(id);
    setOpzioneScelta("");
  }

  async function eseguiRilevazione() {
    if (caricamento) return;
    setErroreGeo(null);
    try {
      const esito = await motore.rilevaPosizione();
      setEsitoGeo(esito);
      setCursor({ lat: esito.posizione.lat, lng: esito.posizione.lng });
      setTick((t) => t + 1);
    } catch (err) {
      setErroreGeo(
        err instanceof Error
          ? err.message
          : "Permesso posizione negato o timeout GPS."
      );
    }
  }

  async function handleClickMappa(e: MouseEvent<SVGSVGElement>) {
    if (modalita !== "SIMULAZIONE" || caricamento) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * VIEW_W;
    const y = ((e.clientY - rect.top) / rect.height) * VIEW_H;
    const nuovaPos = fromSvgPoint(x, y);
    strategiaSim.impostaPosizione(nuovaPos.lat, nuovaPos.lng, accuratezzaSim);
    setCursor(nuovaPos);
    await eseguiRilevazione();
  }

  function handleCambiaModalita(nuova: "SIMULAZIONE" | "GPS") {
    setModalita(nuova);
    setErroreGeo(null);
    if (nuova === "SIMULAZIONE") {
      strategiaSim.impostaPosizione(cursor.lat, cursor.lng, accuratezzaSim);
      motore.setStrategia(strategiaSim);
    } else {
      motore.setStrategia(new StrategiaAvvicinamento(3));
    }
  }

  function handleCambiaAccuratezza(valore: number) {
    setAccuratezzaSim(valore);
    strategiaSim.impostaPosizione(cursor.lat, cursor.lng, valore);
  }

  async function handleAvviaQuiz() {
    if (!missioneAttiva || missioneAttiva.stato !== "DISPONIBILE") return;
    setErroreDb(null);
    try {
      await repository.salvaStatoMissione(
        ID_ITINERARIO_DEMO,
        poiAttivo.id,
        "IN_CORSO"
      );
      missioneAttiva.avviaQuiz();
      setTick((t) => t + 1);
    } catch (err) {
      setErroreDb(
        err instanceof Error ? err.message : "Errore nel salvataggio dello stato."
      );
    }
  }

  async function handleInviaRisposta() {
    if (!missioneAttiva || !opzioneScelta || missioneAttiva.stato !== "IN_CORSO") {
      return;
    }
    setErroreDb(null);

    const timestamp = Date.now();
    const evento: EventoDiGioco = {
      id: crypto.randomUUID(),
      tipo: "RISPOSTA_QUIZ",
      idGiocatore: ID_GIOCATORE,
      idSquadra: SQUADRA_LOCALE,
      idItinerario: ID_ITINERARIO_DEMO,
      idPoi: poiAttivo.id,
      timestamp,
      risposta: opzioneScelta,
    };

    const corretta = regole.verificaRisposta(evento);
    const punti = regole.calcolaPunteggio(evento);
    const rispostaSalvata: RispostaSalvata = {
      idPoi: poiAttivo.id,
      idItinerario: ID_ITINERARIO_DEMO,
      risposta: opzioneScelta,
      corretta,
      punti,
      timestamp,
    };

    try {
      await repository.salvaRisposta(rispostaSalvata, evento);
      missioneAttiva.inviaRisposta();
      setEsiti((prev) => ({
        ...prev,
        [poiAttivo.id]: { risposta: opzioneScelta, corretta, punti },
      }));
      const aggiornati = await repository.getTuttiEventiOutbox();
      setOutbox(aggiornati);
      setOpzioneScelta("");
      setTick((t) => t + 1);
    } catch (err) {
      setErroreDb(
        err instanceof Error
          ? err.message
          : "Errore nel salvataggio della risposta su IndexedDB."
      );
    }
  }

  return (
    <div className="app">
      <header className="header">
        <h1>{NOME_APP}</h1>
        <p className="muted">
          Rete: <strong>{online ? "Online" : "Offline"}</strong> | Service
          Worker: <strong>{statoSw}</strong> | Contenuti:{" "}
          <strong>
            {versioneContenuto !== null ? `v${versioneContenuto}` : "cache/seed"}
          </strong>
        </p>
        {erroreDb && <p className="geo-err">Errore database locale: {erroreDb}</p>}
      </header>

      <main className="grid">
        <section className="card">
          <h2>Mappa (SVG locale, 1 px = 1 m)</h2>
          <svg
            className="mappa"
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            role="img"
            aria-label="Mappa dei punti di interesse"
            onClick={handleClickMappa}
            style={{
              cursor: modalita === "SIMULAZIONE" ? "crosshair" : "default",
            }}
          >
            {pois.map((poi) => {
              const { x, y } = toSvgPoint(poi.coordinate);
              const stato = missioni.get(poi.id)?.stato ?? "BLOCCATA";
              const colore = COLORE_STATO[stato];
              const selezionato = poi.id === poiAttivo.id;
              const labelSinistra = poi.id === "poi-2";

              return (
                <g
                  key={poi.id}
                  onClick={() => selezionaPoi(poi.id)}
                  style={{ cursor: "pointer" }}
                >
                  <circle
                    cx={x}
                    cy={y}
                    r={poi.raggioMetri}
                    fill={colore}
                    fillOpacity={selezionato ? 0.3 : 0.16}
                    stroke={colore}
                    strokeWidth={selezionato ? 3 : 1.5}
                  />
                  <circle cx={x} cy={y} r={4} fill={colore} />
                  <text
                    x={
                      labelSinistra
                        ? x - poi.raggioMetri - 8
                        : x + poi.raggioMetri + 8
                    }
                    y={y + 4}
                    textAnchor={labelSinistra ? "end" : "start"}
                    fontSize={12}
                    fontWeight={selezionato ? 700 : 500}
                    fill="#0f172a"
                  >
                    {poi.id} ({poi.raggioMetri} m)
                  </text>
                </g>
              );
            })}

            <circle
              cx={cursorSvg.x}
              cy={cursorSvg.y}
              r={
                modalita === "SIMULAZIONE"
                  ? accuratezzaSim
                  : esitoGeo?.posizione.accuratezzaMetri ?? 10
              }
              fill="#0284c7"
              fillOpacity={0.12}
              stroke="#0284c7"
              strokeDasharray="4 3"
              strokeWidth={1.5}
              pointerEvents="none"
            />
            <circle
              cx={cursorSvg.x}
              cy={cursorSvg.y}
              r={5}
              fill="#0284c7"
              stroke="#ffffff"
              strokeWidth={2}
              pointerEvents="none"
            />
          </svg>

          <div className="geo-panel">
            <div className="geo-row">
              <label>
                Modalità:{" "}
                <select
                  value={modalita}
                  onChange={(e) =>
                    handleCambiaModalita(
                      e.target.value as "SIMULAZIONE" | "GPS"
                    )
                  }
                >
                  <option value="SIMULAZIONE">Simulazione (clic mappa)</option>
                  <option value="GPS">GPS reale (Avvicinamento)</option>
                </select>
              </label>
              <button
                type="button"
                className="btn"
                disabled={caricamento}
                onClick={eseguiRilevazione}
              >
                Rileva posizione qui
              </button>
            </div>

            {modalita === "SIMULAZIONE" && (
              <div className="geo-row">
                <label>
                  Accuratezza GPS simulata: <strong>{accuratezzaSim} m</strong>{" "}
                  <input
                    type="range"
                    min={5}
                    max={40}
                    step={5}
                    value={accuratezzaSim}
                    onChange={(e) =>
                      handleCambiaAccuratezza(Number(e.target.value))
                    }
                  />
                </label>
              </div>
            )}

            {esitoGeo && (
              <div>
                Distanza dal PoI più vicino ({esitoGeo.poiPiuVicinoId}):{" "}
                <strong>{esitoGeo.distanzaMinimaMetri.toFixed(1)} m</strong>
                <br />
                Conferme nella geofence:{" "}
                <strong>
                  {esitoGeo.conferme} / {esitoGeo.confermeRichieste}
                </strong>{" "}
                {esitoGeo.poiInGeofenceId
                  ? `(${esitoGeo.poiInGeofenceId})`
                  : "(fuori dai cerchi)"}
                {esitoGeo.segnaleImpreciso && (
                  <p className="geo-warn">
                    Segnale impreciso (&gt; 20 m): richieste 3 conferme
                    consecutive.
                  </p>
                )}
              </div>
            )}

            {erroreGeo && <p className="geo-err">{erroreGeo}</p>}
          </div>

          <div className="poi-list">
            {pois.map((poi) => {
              const stato = missioni.get(poi.id)?.stato ?? "BLOCCATA";
              return (
                <button
                  key={poi.id}
                  type="button"
                  className={`poi-btn ${poi.id === poiAttivo.id ? "active" : ""}`}
                  onClick={() => selezionaPoi(poi.id)}
                >
                  <span>{poi.nome}</span>
                  <span
                    className="badge"
                    style={{ background: COLORE_STATO[stato] }}
                  >
                    {stato}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="card">
          <h2>Scheda missione</h2>
          <p>
            <strong>{poiAttivo.nome}</strong>{" "}
            <span
              className="badge"
              style={{ background: COLORE_STATO[statoAttivo] }}
            >
              {statoAttivo}
            </span>
          </p>
          <p className="muted">
            Geofence: raggio {poiAttivo.raggioMetri} m | Lat{" "}
            {poiAttivo.coordinate.lat}, Lng {poiAttivo.coordinate.lng}
          </p>
          <p>{poiAttivo.storia}</p>

          {statoAttivo === "BLOCCATA" && (
            <p className="muted">
              Clicca dentro il cerchio del PoI sulla mappa e conferma 3 letture
              consecutive per sbloccare la missione.
            </p>
          )}

          {statoAttivo === "DISPONIBILE" && (
            <button
              type="button"
              className="btn"
              disabled={caricamento}
              onClick={handleAvviaQuiz}
            >
              Avvia quiz
            </button>
          )}

          {statoAttivo === "IN_CORSO" && (
            <div>
              <p>
                <strong>{poiAttivo.quiz.domanda}</strong>
              </p>
              <div className="quiz-opzioni">
                {poiAttivo.quiz.opzioni.map((opzione) => (
                  <label key={opzione}>
                    <input
                      type="radio"
                      name="quiz-opzione"
                      value={opzione}
                      checked={opzioneScelta === opzione}
                      onChange={() => setOpzioneScelta(opzione)}
                    />{" "}
                    {opzione}
                  </label>
                ))}
              </div>
              <button
                type="button"
                className="btn"
                disabled={!opzioneScelta || caricamento}
                onClick={handleInviaRisposta}
              >
                Invia risposta
              </button>
            </div>
          )}

          {(statoAttivo === "COMPLETATA" || statoAttivo === "SINCRONIZZATA") &&
            esitoAttivo && (
              <div className="esito">
                <strong>
                  {esitoAttivo.corretta ? "Risposta corretta" : "Risposta errata"}
                </strong>
                <br />
                Risposta data: {esitoAttivo.risposta}
                <br />
                Punti provvisori: +{esitoAttivo.punti}
                <br />
                <span className="muted">
                  Salvato in IndexedDB (outbox in attesa del server).
                </span>
              </div>
            )}
        </section>

        <section className="card">
          <h2>Classifica provvisoria</h2>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Squadra</th>
                <th>Punti</th>
              </tr>
            </thead>
            <tbody>
              {classifica.map((voce, idx) => (
                <tr key={voce.idSquadra}>
                  <td>{idx + 1}</td>
                  <td>{voce.idSquadra}</td>
                  <td>{voce.punti}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="outbox-box">
            <strong>Outbox locale (IndexedDB)</strong>: {eventiInAttesa} in
            attesa
            {outbox.length === 0 ? (
              <p className="muted">Nessun evento in coda.</p>
            ) : (
              <ul className="outbox-list">
                {outbox.map((item) => (
                  <li key={item.id}>
                    <code>{item.evento.tipo}</code> ({item.evento.idPoi}) —{" "}
                    <strong>{item.stato}</strong>{" "}
                    <span className="muted">[{item.id.slice(0, 8)}]</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}